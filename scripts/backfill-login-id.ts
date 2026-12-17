/**
 * Idempotent Backfill Script: Populate `User.loginId` for all existing users.
 *
 * Uses raw SQL (`$queryRaw` / `$executeRaw`) so it runs safely even when the
 * local Prisma schema already declares `loginId String @unique` (NOT NULL)
 * while production DB rows still contain `NULL` values (avoids Prisma P2032).
 *
 * Rules:
 *   - Non-STUDENT roles (Staff / Admin / Tutor / CS / etc.):
 *       base loginId = email.toLowerCase().trim()
 *   - STUDENT role:
 *       base loginId = normalized Indonesian WA digits from `phoneNumber` (e.g. 0812xxx -> 62812xxx)
 *       If `phoneNumber` is empty or invalid (< 8 digits), fall back to email.toLowerCase().trim().
 *   - Collision handling:
 *       If `base` is already taken (e.g. siblings sharing a parent's WA number),
 *       assign `${base}-2`, `${base}-3`, ... deterministically ordered by `createdAt ASC`.
 *   - Idempotent:
 *       Users who already have a non-null, non-empty `loginId` are preserved and skipped.
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

type RawUserRow = {
  id: string;
  name: string;
  email: string | null;
  role: string;
  phoneNumber: string | null;
  loginId: string | null;
  createdAt: Date;
};

function sanitizePhoneNumber(phone: string): string {
  if (!phone) return "";
  return phone.replace(/\D/g, "");
}

function normalizeWaToBaseLoginId(rawPhone: string | null | undefined): string {
  const digits = sanitizePhoneNumber(rawPhone || "");
  if (digits.length < 8) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

function allocateUniqueLoginId(base: string, usedSet: Set<string>): string {
  const cleanBase = base.trim().toLowerCase();
  if (!usedSet.has(cleanBase)) {
    usedSet.add(cleanBase);
    return cleanBase;
  }
  let suffix = 2;
  while (usedSet.has(`${cleanBase}-${suffix}`)) {
    suffix++;
  }
  const candidate = `${cleanBase}-${suffix}`;
  usedSet.add(candidate);
  return candidate;
}

async function main() {
  console.log("=== 🚀 Starting Raw-SQL Idempotent User.loginId Backfill ===");

  const allUsers = await prisma.$queryRaw<RawUserRow[]>`
    SELECT
      "id",
      "name",
      "email",
      "role"::text AS "role",
      "phoneNumber",
      "loginId",
      "createdAt"
    FROM "User"
    ORDER BY "createdAt" ASC, "id" ASC
  `;

  console.log(`Total users in database: ${allUsers.length}`);

  // Seed usedSet with all already-assigned loginIds so re-runs stay 100% idempotent
  const usedLoginIds = new Set<string>();
  for (const u of allUsers) {
    if (u.loginId && u.loginId.trim() !== "") {
      usedLoginIds.add(u.loginId.trim().toLowerCase());
    }
  }

  const usersToBackfill = allUsers.filter((u) => !u.loginId || u.loginId.trim() === "");
  console.log(`Users already having loginId (skipped): ${allUsers.length - usersToBackfill.length}`);
  console.log(`Users needing backfill: ${usersToBackfill.length}`);

  let updatedStaff = 0;
  let updatedStudentsFromWa = 0;
  let updatedStudentsFromEmailFallback = 0;
  let suffixedCount = 0;

  for (const user of usersToBackfill) {
    const cleanEmail = (user.email || "").trim().toLowerCase();
    let baseCandidate = "";
    let source: "STAFF_EMAIL" | "STUDENT_WA" | "STUDENT_EMAIL_FALLBACK";

    if (user.role !== "STUDENT") {
      baseCandidate = cleanEmail || `staff-${user.id}`;
      source = "STAFF_EMAIL";
    } else {
      const normalizedWa = normalizeWaToBaseLoginId(user.phoneNumber);
      if (normalizedWa) {
        baseCandidate = normalizedWa;
        source = "STUDENT_WA";
      } else {
        baseCandidate = cleanEmail || `student-${user.id}`;
        source = "STUDENT_EMAIL_FALLBACK";
      }
    }

    const assignedLoginId = allocateUniqueLoginId(baseCandidate, usedLoginIds);
    const wasSuffixed = assignedLoginId !== baseCandidate.toLowerCase();

    await prisma.$executeRaw`
      UPDATE "User"
      SET "loginId" = ${assignedLoginId}
      WHERE "id" = ${user.id}
    `;

    if (source === "STAFF_EMAIL") updatedStaff++;
    else if (source === "STUDENT_WA") updatedStudentsFromWa++;
    else updatedStudentsFromEmailFallback++;

    if (wasSuffixed) {
      suffixedCount++;
      console.log(
        `  ↪ [DUPLICATE WA/ID SUFFIX] ${user.name} (${user.role}) → loginId: "${assignedLoginId}" (WA: ${user.phoneNumber || "-"})`
      );
    }
  }

  const countRows = await prisma.$queryRaw<Array<{ count: number }>>`
    SELECT COUNT(*)::int AS "count"
    FROM "User"
    WHERE "loginId" IS NULL OR TRIM("loginId") = ''
  `;
  const remainingNullCount = countRows[0]?.count ?? 0;

  console.log("\n=== ✅ Backfill Summary ===");
  console.log(`Staff updated (from email):                  ${updatedStaff}`);
  console.log(`Students updated (from WA / phoneNumber):    ${updatedStudentsFromWa}`);
  console.log(`Students updated (fallback to email):        ${updatedStudentsFromEmailFallback}`);
  console.log(`Users assigned collision suffix (-2, -3...): ${suffixedCount}`);
  console.log(`Remaining users with NULL/empty loginId:     ${remainingNullCount}`);

  if (remainingNullCount === 0) {
    console.log("\n🎉 ALL USERS NOW HAVE A UNIQUE loginId! Safe to run `npx prisma db push`.");
  } else {
    console.error("\n⚠️ WARNING: Some users still have NULL/empty loginId. Do NOT enforce NOT NULL yet!");
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error("❌ Backfill failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
