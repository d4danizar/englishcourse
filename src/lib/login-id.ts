/**
 * Canonical Login ID utilities for multi-sibling / shared-parent-WA support.
 *
 * Rules:
 * - Staff (non-STUDENT): loginId is their lowercased email.
 * - Students: loginId is their canonical Indonesian WA digits (628...),
 *   with automatic "-2", "-3", ... suffixes for siblings sharing the same parent WA.
 *   Falls back to lowercased email if phoneNumber is empty/invalid.
 */

export function sanitizeDigits(raw: string | null | undefined): string {
  if (!raw) return "";
  return String(raw).replace(/\D/g, "");
}

/**
 * Normalizes an Indonesian phone number to canonical "62..." digits (no plus sign).
 * Returns "" if fewer than 8 digits.
 */
export function normalizeWaToBaseLoginId(rawPhone: string | null | undefined): string {
  const digits = sanitizeDigits(rawPhone);
  if (digits.length < 8) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

/**
 * Normalizes a user-typed login identifier (email OR phone/WA loginId with optional -2/-3 suffix).
 * Examples:
 *   "Admin@Test.com"     -> "admin@test.com"
 *   "081234567890"       -> "6281234567890"
 *   "+62 812-3456-7890"  -> "6281234567890"
 *   "081234567890-2"     -> "6281234567890-2"
 *   "6281234567890-3"    -> "6281234567890-3"
 */
export function normalizeLoginIdentifier(rawInput: string): string {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) return "";

  if (trimmed.includes("@")) {
    return trimmed.toLowerCase();
  }

  // Check for sibling suffix "-2", "-3", ... (1-3 digits) after a valid >=8 digit phone base
  const suffixMatch = trimmed.match(/^(.*)-([1-9]\d{0,2})$/);
  if (suffixMatch) {
    const basePart = suffixMatch[1];
    const suffixNum = suffixMatch[2];
    const baseDigits = sanitizeDigits(basePart);
    if (baseDigits.length >= 8) {
      const normalizedBase = normalizeWaToBaseLoginId(basePart);
      if (normalizedBase) {
        return `${normalizedBase}-${suffixNum}`;
      }
    }
  }

  // Plain phone number without suffix
  const plainPhone = normalizeWaToBaseLoginId(trimmed);
  if (plainPhone) {
    return plainPhone;
  }

  return trimmed.toLowerCase();
}

/**
 * Generates a guaranteed-unique `loginId` inside a Prisma client or transaction (`tx`).
 */
export async function generateUniqueLoginId(
  db: { user: { findMany: (args: any) => Promise<Array<{ loginId: string }>> } },
  options: {
    role: string;
    phoneNumber?: string | null;
    email?: string | null;
  }
): Promise<string> {
  const cleanEmail = String(options.email || "").trim().toLowerCase();
  let base = "";

  if (options.role !== "STUDENT") {
    base = cleanEmail;
  } else {
    const waBase = normalizeWaToBaseLoginId(options.phoneNumber);
    base = waBase || cleanEmail;
  }

  if (!base) {
    base = `user-${Date.now()}`;
  }

  const existingRows = await db.user.findMany({
    where: {
      OR: [
        { loginId: base },
        { loginId: { startsWith: `${base}-` } },
      ],
    },
    select: { loginId: true },
  });

  const usedSet = new Set(existingRows.map((r) => String(r.loginId).toLowerCase()));
  if (!usedSet.has(base)) {
    return base;
  }

  let suffix = 2;
  while (usedSet.has(`${base}-${suffix}`)) {
    suffix++;
  }
  return `${base}-${suffix}`;
}
