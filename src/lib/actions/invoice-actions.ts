"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "../auth";
import { prisma } from "../prisma";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { calculateFinalPrice, getProgramDurationConfig } from "../utils/pricing";
import { nextMonday, addWeeks, addMonths } from "date-fns";
import { getBranchFilter } from "@/lib/actions/branch-actions";
import { calculateEndDate } from "@/lib/offday-utils";
import {
  generateUniqueLoginId,
  normalizeWaToBaseLoginId,
  sanitizeDigits,
} from "@/lib/login-id";

const STAFF_ALLOWED = ["SUPER_ADMIN", "CS"];

/**
 * Normalizes any payment method string to strictly "CASH" or "TRANSFER".
 * Prevents polluting the DB with values like "DP", "FULL", "CASH_ON_SITE", etc.
 */
function sanitizePaymentMethod(raw: string | null | undefined): "CASH" | "TRANSFER" {
  const upper = String(raw || "").toUpperCase().trim();
  if (upper.includes("CASH")) return "CASH";
  if (upper.includes("TRANSFER")) return "TRANSFER";
  // Log a warning if we receive an unexpected value
  if (upper && !["CASH", "TRANSFER"].includes(upper)) {
    console.warn(`[sanitizePaymentMethod] Unexpected value "${raw}" — falling back to TRANSFER.`);
  }
  return "TRANSFER"; // Safe default
}

// ── 1. Create Invoice (CS / SUPER_ADMIN) ─────────────────────────────────────
export async function createInvoice(
  leadId: string,
  programName: string,
  duration: string,
  paymentType: "DP" | "FULL" = "DP",
  dpAmount: number = 0,
  paymentChannel: "CASH" | "TRANSFER" = "TRANSFER",
  manualDiscount: number = 0,
  options?: {
    isRepeatOrder?: boolean;
    targetUserId?: string | null;
  }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return { error: "Sesi tidak valid." };
    if (!STAFF_ALLOWED.includes(session.user.role as string)) {
      return { error: "Tidak memiliki hak akses." };
    }

    if (!programName) {
      return { error: "Program wajib dipilih." };
    }

    const durationConfig = getProgramDurationConfig(programName);
    let effectiveDuration = "";
    if (durationConfig.hasMultipleDurations) {
      const validValues = durationConfig.options.map((o) => o.value);
      if (!duration || !validValues.includes(duration)) {
        return { error: "Durasi program wajib dipilih." };
      }
      effectiveDuration = duration;
    } else {
      effectiveDuration = durationConfig.fixedDurationValue || "";
    }

    // Auto-generate invoice number: INV-YYYYMMDD-XXXX
    const now = new Date();
    const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const rnd = Math.floor(1000 + Math.random() * 9000);
    const invoiceNumber = `INV-${dateStr}-${rnd}`;

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { whatsapp: true }
    });

    if (!lead) return { error: "Lead tidak ditemukan." };

    const isMembership = programName.toLowerCase().includes("membership");

    // Explicit Repeat Order check (NEVER infer from phoneNumber alone so siblings still pay registration fee)
    let isRepeatOrder = false;
    let validatedTargetUserId: string | null = null;

    if (options?.isRepeatOrder) {
      if (!options.targetUserId) {
        return { error: "Pilih siswa lama yang valid untuk Repeat Order." };
      }
      const targetUser = await prisma.user.findUnique({
        where: { id: options.targetUserId },
        select: { id: true, role: true },
      });
      if (!targetUser || targetUser.role !== "STUDENT") {
        return { error: "Akun siswa lama untuk Repeat Order tidak ditemukan." };
      }
      validatedTargetUserId = targetUser.id;
      isRepeatOrder = !isMembership;
    }

    const { totalAmount: normalTotal } = calculateFinalPrice({
      programName,
      duration: effectiveDuration,
      isRepeatOrder,
    });

    if (normalTotal <= 0) {
      return { error: "Harga program tidak ditemukan. Periksa pilihan program dan durasi." };
    }

    if (isRepeatOrder) {
      console.log(`[INFO] Explicit repeat order for User ${validatedTargetUserId} on "${programName}". Registration fee waived.`);
    }

    // Validate manual discount: 0 <= discount <= normalTotal
    const parsedDiscount = Math.round(Number(manualDiscount) || 0);
    if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
      return { error: "Nominal potongan harga tidak boleh kurang dari Rp 0." };
    }
    if (parsedDiscount > normalTotal) {
      return { error: `Potongan harga tidak boleh melebihi harga normal (Rp ${normalTotal.toLocaleString("id-ID")}).` };
    }

    const netTotal = normalTotal - parsedDiscount;

    // Validate DP amount: 0 < dpAmount <= netTotal
    let paidAmount = netTotal;
    if (paymentType === "DP") {
      const parsedDp = Math.round(Number(dpAmount) || 0);
      if (!Number.isFinite(parsedDp) || parsedDp <= 0) {
        return { error: "Nominal DP harus lebih dari Rp 0." };
      }
      if (parsedDp > netTotal) {
        return { error: `Nominal DP tidak boleh melebihi total tagihan (Rp ${netTotal.toLocaleString("id-ID")}).` };
      }
      paidAmount = parsedDp;
    }

    const finalProgramName =
      durationConfig.hasMultipleDurations && effectiveDuration
        ? `${programName} — ${effectiveDuration}`
        : programName;
    const newAmountDue = Math.max(0, netTotal - paidAmount);

    const branchFilter = await getBranchFilter();

    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber,
        leadId,
        userId: validatedTargetUserId,
        programName: finalProgramName,
        programType: programName,
        durationOption: effectiveDuration || null,
        manualDiscount: parsedDiscount,
        amountDue: newAmountDue,
        totalAmount: netTotal,
        paidAmount,
        status: "PENDING",
        paymentMethod: sanitizePaymentMethod(paymentChannel),
        studentData: {
          paymentChannel,
          paymentType,
          isRepeatOrder,
          targetUserId: validatedTargetUserId,
          lockedProgramType: programName,
          lockedDurationOption: effectiveDuration || null,
          manualDiscount: parsedDiscount,
        },
        branch: branchFilter.branch,
      },
    });

    revalidatePath("/admin/crm");
    return { success: true, invoiceNumber: invoice.invoiceNumber };
  } catch (err) {
    console.error("[createInvoice]", err);
    return { error: "Terjadi kesalahan saat membuat invoice. Silakan coba lagi." };
  }
}

// ── 2. Submit Payment Proof (public — by prospective student) ─────────────────
export async function submitPaymentProof(
  invoiceId: string,
  studentData: {
    name: string;
    email: string;
    whatsapp: string;
    school: string;
    program: string;
    [key: string]: any;
  },
  proofString: string | null,
  paymentChannel: string = "TRANSFER"
) {
  try {
    if (!invoiceId || !studentData.email || !studentData.whatsapp) {
      return { error: "Data tidak lengkap. Pastikan semua field wajib diisi." };
    }

    const existingInvoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
    });
    if (!existingInvoice) {
      return { error: "Invoice tidak ditemukan." };
    }

    // Sanitize the payment channel — only "CASH" or "TRANSFER" allowed
    const sanitizedMethod = sanitizePaymentMethod(paymentChannel);

    // For TRANSFER: proof URL is required. For CASH: proof is null (no fake string).
    if (sanitizedMethod === "TRANSFER" && !proofString) {
      return { error: "Bukti transfer wajib diunggah untuk pembayaran Transfer." };
    }

    const existingStudentData = (existingInvoice.studentData as Record<string, any>) || {};
    const lockedProgramType = existingInvoice.programType;
    const lockedDurationOption = existingInvoice.durationOption;

    // Enforce CS-locked program & duration on the server so client cannot tamper
    const mergedStudentData: Record<string, any> = {
      ...existingStudentData,
      ...(studentData as any),
      paymentChannel: sanitizedMethod,
    };

    let nextProgramName = studentData.program || existingInvoice.programName;
    if (lockedProgramType) {
      mergedStudentData.activeProgram = lockedProgramType;
      if (lockedDurationOption) {
        mergedStudentData.durationOption = lockedDurationOption;
      }

      if (lockedProgramType === "Regular") {
        // Student still picks a session/time slot for Regular
        nextProgramName = studentData.programBatch
          ? `Regular — ${studentData.programBatch}`
          : existingInvoice.programName;
      } else {
        // Keep CS-locked programName intact
        nextProgramName = existingInvoice.programName;
      }
      mergedStudentData.program = nextProgramName;
    }

    // Update invoice: save student data + proof, change status, and correctly record paymentMethod
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        status: "WAITING_CONFIRMATION",
        studentData: mergedStudentData,
        paymentMethod: sanitizedMethod,       // ✅ Clean CASH or TRANSFER in the column
        paymentProof: sanitizedMethod === "TRANSFER" ? proofString : null, // ✅ null for cash, URL for transfer
        programName: nextProgramName || undefined,
      },
    });

    return { success: true };
  } catch (err) {
    console.error("[submitPaymentProof]", err);
    return { error: "Gagal menyimpan data. Silakan coba lagi." };
  }
}

// ── 3. Approve Payment (CS/SUPER_ADMIN) ──────────────────────────────────────
//    Transaction: Invoice → PAID + create Student User + Lead → CLOSED_WON
// ── 3. Approve Payment (CS/SUPER_ADMIN) ──────────────────────────────────────
//    Transaction: Invoice → PAID/DP_PAID + create Student User + Lead → CLOSED_WON
export async function approvePayment(invoiceId: string, paymentMethod: string = "TRANSFER") {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return { error: "Sesi tidak valid." };
    if (!STAFF_ALLOWED.includes(session.user.role as string)) {
      return { error: "Tidak memiliki hak akses." };
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        lead: true,
        user: { select: { id: true, name: true, loginId: true } },
      },
    });
    if (!invoice) return { error: "Invoice tidak ditemukan." };

    if (invoice.status !== "WAITING_CONFIRMATION") {
      return { error: `Invoice berstatus "${invoice.status}" — hanya WAITING_CONFIRMATION yang bisa diverifikasi.` };
    }

    const data = invoice.studentData as any;

    if (!data?.email || !data?.whatsapp) {
      return { error: "Data siswa (email/WA) tidak ditemukan di invoice ini. Pastikan siswa sudah mengisi form." };
    }

    const parsedName = typeof data.name === "string" ? data.name.trim() : "";
    const email = String(data.email).trim().toLowerCase();
    const rawWhatsapp = String(data.whatsapp).trim();
    const cleanWa = normalizeWaToBaseLoginId(rawWhatsapp) || sanitizeDigits(rawWhatsapp) || rawWhatsapp;
    const initialPassword = sanitizeDigits(rawWhatsapp) || rawWhatsapp;

    // Prioritize the child's name entered on the checkout form over parent Lead.name
    const studentName = parsedName || invoice.user?.name || invoice.lead?.name || "Siswa";
    const passwordHash = await bcrypt.hash(initialPassword, 10);

    const cashflowCount = await prisma.cashflow.count({ where: { invoiceId: invoice.id } });
    const isPelunasanVerify = cashflowCount > 0 && invoice.paidAmount < invoice.totalAmount;

    // Parse the existing studentData JSON early
    let studentDataObj: any = typeof invoice.studentData === 'string' 
      ? JSON.parse(invoice.studentData as string) 
      : invoice.studentData || {};

    const isDP = studentDataObj.paymentType === "DP" || (invoice.paidAmount > 0 && invoice.paidAmount < invoice.totalAmount);

    let newStatus = isDP ? "DP_PAID" : "PAID";
    let amountToLog = invoice.paidAmount;
    let finalPaidAmount = invoice.paidAmount;
    let paymentLabel = isDP ? "Pembayaran DP" : "Pelunasan";

    if (isPelunasanVerify) {
      newStatus = "PAID";
      amountToLog = invoice.totalAmount - invoice.paidAmount;
      finalPaidAmount = invoice.totalAmount;
      paymentLabel = "Pelunasan";
    }

    // Tentukan kategori cashflow secara dinamis
    let cashflowCategory = isDP ? "DP" : "PELUNASAN";
    if (isPelunasanVerify) {
      cashflowCategory = "PELUNASAN";
    }

    const oldMethod = invoice.paymentMethod;
    // Sanitize: ensure we only ever write "CASH" or "TRANSFER" to the DB
    const newMethod = sanitizePaymentMethod(paymentMethod);

    if (isPelunasanVerify && oldMethod && oldMethod !== newMethod) {
      const mixNote = `DP via ${oldMethod}, Pelunasan via ${newMethod}`;
      const existingNotes = studentDataObj.notes || "";
      if (!existingNotes.includes(mixNote)) {
        studentDataObj.notes = existingNotes ? `${existingNotes} | ${mixNote}` : mixNote;
      }
    } else if (invoice.paidAmount === 0 && !isPelunasanVerify) {
      const mixNote = `Pembayaran via ${newMethod}`;
      const existingNotes = studentDataObj.notes || "";
      if (!existingNotes.includes(mixNote)) {
        studentDataObj.notes = existingNotes ? `${existingNotes} | ${mixNote}` : mixNote;
      }
    }

    // Track final loginId created/resolved inside transaction for portal credentials message
    let resolvedLoginId = invoice.user?.loginId || cleanWa;

    // Atomic transaction: Invoice update + Cashflow + User/Enrollment creation (anti-overwrite) + Lead update
    await prisma.$transaction(async (tx) => {
      // 1. Mark invoice as PAID / DP_PAID
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: newStatus as any,
          paidAmount: finalPaidAmount,
          paymentMethod: newMethod,
          studentData: studentDataObj,
        },
      });

      // 1b. Insert Cashflow log for this income
      await tx.cashflow.create({
        data: {
          type: "INCOME",
          category: cashflowCategory as any,
          amount: amountToLog,
          description: `${paymentLabel} - ${studentName}`,
          invoiceId: invoice.id,
          recordedById: (session.user as any)?.id || null,
          branch: invoice.branch,
          paymentMethod: newMethod, // ✅ Permanently records CASH or TRANSFER at time of transaction
        } as any
      });

      // ==========================================================
      // 2. EKSTRAKSI DATA AKADEMIK (DIJALANKAN UNTUK SEMUA APPROVAL)
      // ==========================================================
      const dataPayload = (invoice.studentData as any) || {};

      // A. Ambil string paling mentah dari segala sumber
      const rawProgram = String(invoice.programType || dataPayload.activeProgram || dataPayload.program || invoice.programName || "").toLowerCase();

      let finalActiveProgram = "Unknown";
      let finalBatch = dataPayload.programBatch || dataPayload.session || null;

      // B. JARING PROGRAM (Keyword Matching Mutlak)
      if (rawProgram.includes("holiday kids - fullday")) finalActiveProgram = "Holiday Kids - Fullday";
      else if (rawProgram.includes("holiday kids - camp")) finalActiveProgram = "Holiday Kids - Camp";
      else if (rawProgram.includes("holiday teens - fullday")) finalActiveProgram = "Holiday Teens - Fullday";
      else if (rawProgram.includes("holiday teens - camp")) finalActiveProgram = "Holiday Teens - Camp";
      else if (rawProgram.includes("regular")) finalActiveProgram = "Regular";
      else if (rawProgram.includes("fullday")) finalActiveProgram = "Fullday";
      else if (rawProgram.includes("asrama")) finalActiveProgram = "Asrama";
      else if (rawProgram.includes("english on saturday") || rawProgram.includes("eos")) finalActiveProgram = "English on Saturday";
      else if (rawProgram.includes("efk")) finalActiveProgram = "EFK";
      else if (rawProgram.includes("eft")) finalActiveProgram = "EFT";
      else if (rawProgram.includes("toefl")) finalActiveProgram = "TOEFL";
      else if (rawProgram.includes("private")) finalActiveProgram = "Private";

      // C. JARING SESI / JAM (Regex)
      const timeRegex = /(\d{2}:\d{2}\s*[-—–]\s*\d{2}:\d{2})/;
      const match = String(dataPayload.program || invoice.programName || "").match(timeRegex);
      if (match) {
        finalBatch = match[0].replace(/\s*[-—–]\s*/, ' - ');
      }

      if (!finalBatch) {
        if (finalActiveProgram === "Regular") {
          finalBatch = dataPayload.session || "Unspecified";
        } else if (finalActiveProgram.includes("Holiday")) {
          finalBatch = dataPayload.gelombang || dataPayload.programBatch || dataPayload.durationOption || dataPayload.duration || "Unspecified";
        } else {
          // Untuk Non-Regular, gunakan duration sebagai batch agar tidak kosong di data admin
          finalBatch = dataPayload.durationOption || dataPayload.duration || dataPayload.session || "Unspecified";
        }
      }

      // D. Kalkulasi Durasi & End Date
      const durationOption = invoice.durationOption || dataPayload.durationOption || dataPayload.duration || null;
      const batchSchedule = dataPayload.batchSchedule || dataPayload.batch || null;
      const rawStartDate = dataPayload.startDate;
      const calculatedStartDate = rawStartDate ? new Date(rawStartDate) : new Date();

      let finalDurationOption = durationOption || "1_MONTH"; // default fallback

      if (finalActiveProgram === "Regular") {
        finalDurationOption = "1_MONTH";
      } else if (finalActiveProgram === "English on Saturday") {
        finalDurationOption = "2_MONTHS";
      } else if (finalActiveProgram === "EFK" || finalActiveProgram === "EFT") {
        finalDurationOption = "6_MONTHS";
      } else if (finalActiveProgram === "Fullday" || finalActiveProgram === "Asrama") {
        finalDurationOption = durationOption || "1_MONTH"; // Fallback aman
      } else if (finalActiveProgram.includes("Holiday")) {
        const rawHolidayDur = String(
          durationOption || dataPayload.program || invoice.programName || "1_WEEK"
        ).toLowerCase();
        if (rawHolidayDur.includes("4")) finalDurationOption = "4_WEEKS";
        else if (rawHolidayDur.includes("3")) finalDurationOption = "3_WEEKS";
        else if (rawHolidayDur.includes("2")) finalDurationOption = "2_WEEKS";
        else finalDurationOption = "1_WEEK";
      }

      const offDays = await tx.offDay.findMany();
      const calculatedEndDate = calculateEndDate(
        calculatedStartDate, 
        finalDurationOption, 
        offDays, 
        finalActiveProgram, 
        0
      );

      // E. Kalkulasi Jatah Izin (Leave Quota)
      let calculatedLeaveQuota = 0;

      if (finalDurationOption === "1_WEEK") calculatedLeaveQuota = 1;
      else if (finalDurationOption === "2_WEEKS") calculatedLeaveQuota = 2;
      else if (finalDurationOption === "3_WEEKS") calculatedLeaveQuota = 3;
      else if (finalDurationOption === "1_MONTH") calculatedLeaveQuota = 3; // Regular/Fullday 1 Bulan
      else if (finalDurationOption === "2_MONTHS") calculatedLeaveQuota = 5; // English on Saturday / Fullday 2 Bulan
      else if (finalDurationOption === "6_MONTHS") calculatedLeaveQuota = 12; // EFK / EFT
      else if (finalActiveProgram === "Regular") calculatedLeaveQuota = 3; // Fallback untuk Regular

      // 3 & 4. ANTI-OVERWRITE USER & ENROLLMENT HANDLING
      const targetUserId = invoice.userId || studentDataObj.targetUserId || null;

      if (isPelunasanVerify) {
        // CASE A: Pelunasan verification — resolve existing student account (prefer invoice.userId)
        let pelunasanUser = targetUserId
          ? await tx.user.findUnique({ where: { id: targetUserId }, select: { id: true, loginId: true } })
          : null;

        if (!pelunasanUser) {
          // Legacy fallback for pre-migration invoices without invoice.userId
          pelunasanUser =
            (await tx.user.findFirst({
              where: {
                email: { equals: email, mode: "insensitive" },
                name: { equals: studentName, mode: "insensitive" },
              },
              select: { id: true, loginId: true },
            })) ||
            (await tx.user.findFirst({
              where: { email: { equals: email, mode: "insensitive" } },
              select: { id: true, loginId: true },
            }));
        }

        if (pelunasanUser) {
          resolvedLoginId = pelunasanUser.loginId;
          await tx.invoice.update({
            where: { id: invoiceId },
            data: {
              userId: pelunasanUser.id,
              studentData: {
                ...studentDataObj,
                createdLoginId: pelunasanUser.loginId,
              },
            },
          });
        }
      } else if (targetUserId) {
        // CASE B: Explicit Repeat Order — attach new enrollment to the chosen existing student
        const existingTarget = await tx.user.findUnique({
          where: { id: targetUserId },
          select: { id: true, loginId: true, name: true },
        });

        if (!existingTarget) {
          throw new Error("Akun siswa target Repeat Order tidak ditemukan.");
        }

        const duplicateCheck = await tx.enrollment.findFirst({
          where: {
            userId: existingTarget.id,
            programType: finalActiveProgram,
            startDate: calculatedStartDate,
            status: "ACTIVE",
          },
        });

        if (duplicateCheck) {
          throw new Error("Pendaftaran untuk siswa, program, dan tanggal yang sama sudah terproses. Menolak duplikasi data.");
        }

        await tx.user.update({
          where: { id: existingTarget.id },
          data: {
            branch: invoice.branch,
            ...(dataPayload.gender && { gender: dataPayload.gender }),
            ...(dataPayload.birthPlace && { birthPlace: dataPayload.birthPlace }),
            ...(dataPayload.birthDate && { birthDate: new Date(dataPayload.birthDate) }),
            ...(dataPayload.occupation && { occupation: dataPayload.occupation }),
            ...(dataPayload.discoverySource && { discoverySource: dataPayload.discoverySource }),
            ...(dataPayload.address && { address: dataPayload.address }),
            enrollments: {
              create: {
                programType: finalActiveProgram,
                durationOption: finalDurationOption,
                programBatch: finalBatch,
                batchSchedule: batchSchedule,
                startDate: calculatedStartDate,
                endDate: calculatedEndDate,
                leaveQuota: calculatedLeaveQuota,
                leaveUsed: 0,
                tshirtSize: dataPayload.tshirtSize || null,
              },
            },
          },
        });

        resolvedLoginId = existingTarget.loginId;
        await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            userId: existingTarget.id,
            studentData: {
              ...studentDataObj,
              createdLoginId: existingTarget.loginId,
            },
          },
        });
      } else {
        // CASE C: New Student / Sibling — ALWAYS create a brand-new User with atomic unique loginId
        // Duplicate check: block ONLY if same student name + same phoneNumber + same active program & startDate
        const waCandidates = Array.from(new Set([cleanWa, initialPassword, rawWhatsapp].filter(Boolean)));
        const duplicateSiblingCheck = await tx.enrollment.findFirst({
          where: {
            programType: finalActiveProgram,
            startDate: calculatedStartDate,
            status: "ACTIVE",
            user: {
              role: "STUDENT",
              name: { equals: studentName, mode: "insensitive" },
              phoneNumber: { in: waCandidates },
            },
          },
          select: { id: true, userId: true },
        });

        if (duplicateSiblingCheck) {
          console.log(`[WARNING] True duplication blocked for "${studentName}" (${cleanWa}) on ${finalActiveProgram}`);
          throw new Error("Pendaftaran untuk siswa, program, dan tanggal yang sama sudah terproses. Menolak duplikasi data.");
        }

        const generatedLoginId = await generateUniqueLoginId(tx, {
          role: "STUDENT",
          phoneNumber: cleanWa,
          email,
        });

        const createdUser = await tx.user.create({
          data: {
            name: studentName,
            email,
            loginId: generatedLoginId,
            passwordHash,
            phoneNumber: cleanWa,
            role: "STUDENT",
            branch: invoice.branch,
            gender: dataPayload.gender || null,
            birthPlace: dataPayload.birthPlace || null,
            birthDate: dataPayload.birthDate ? new Date(dataPayload.birthDate) : null,
            occupation: dataPayload.occupation || null,
            discoverySource: dataPayload.discoverySource || null,
            address: dataPayload.address || null,
            enrollments: {
              create: {
                programType: finalActiveProgram,
                durationOption: finalDurationOption,
                programBatch: finalBatch,
                batchSchedule: batchSchedule,
                startDate: calculatedStartDate,
                endDate: calculatedEndDate,
                leaveQuota: calculatedLeaveQuota,
                leaveUsed: 0,
                tshirtSize: dataPayload.tshirtSize || null,
              },
            },
          },
          select: { id: true, loginId: true },
        });

        resolvedLoginId = createdUser.loginId;
        await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            userId: createdUser.id,
            studentData: {
              ...studentDataObj,
              createdLoginId: createdUser.loginId,
            },
          },
        });
      }

      // 5. Mark the related Lead as CLOSED_WON and update tshirtSize
      if (invoice.leadId) {
        await tx.lead.update({
          where: { id: invoice.leadId },
          data: { 
            status: "CLOSED_WON",
            ...(dataPayload.tshirtSize && { tshirtSize: dataPayload.tshirtSize }),
          },
        });
      }
    });

    // Revalidate routes so UI updates immediately
    const { revalidatePath } = require("next/cache");
    revalidatePath("/admin/crm");
    revalidatePath("/admin/users");

    const loginUrl = process.env.NEXT_PUBLIC_APP_URL
      ? `${process.env.NEXT_PUBLIC_APP_URL}/login`
      : "https://portal.kampunginggrissolo.com/login";

    return {
      success: true,
      message:
        `Halo ${studentName}! 🎉 Pembayaran DP/Pelunasan untuk program *"${invoice.programName}"* sudah kami konfirmasi.\n\n` +
        `Berikut akun login portal siswa Anda:\n` +
        `🔗 *Portal*: ${loginUrl}\n` +
        `🆔 *ID Login*: ${resolvedLoginId}\n` +
        `🔑 *Password*: ${initialPassword}\n\n` +
        `Mohon segera login dan ganti password Anda. Selamat belajar! 🙌`,
    };
  } catch (err: any) {
    console.error("[approvePayment]", err);
    return { error: err?.message || "Terjadi kesalahan saat memverifikasi pembayaran. Silakan coba lagi." };
  }
}

// ── 4. Settle Payment On-Site (CS) ───────────────────────────────────────────
export async function settlePaymentOnSite(invoiceId: string, settlePaymentChannel: string = "CASH") {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return { error: "Sesi tidak valid." };
    if (!STAFF_ALLOWED.includes(session.user.role as string)) {
      return { error: "Tidak memiliki hak akses." };
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        lead: true,
        user: { select: { name: true } },
      },
    });
    if (!invoice) return { error: "Invoice tidak ditemukan." };

    if (invoice.status !== "DP_PAID") {
      return { error: `Invoice berstatus "${invoice.status}", bukan DP_PAID.` };
    }

    const pelunasanAmount = invoice.totalAmount - invoice.paidAmount;

    const dataPayload = (invoice.studentData as any) || {};
    const parsedName = typeof dataPayload.name === "string" ? dataPayload.name.trim() : "";
    const studentName = parsedName || invoice.user?.name || invoice.lead?.name || "Siswa";

    const oldMethod = invoice.paymentMethod;
    // Sanitize the incoming payment channel — "Lunas On-Site" can be CASH or TRANSFER
    const newMethod = sanitizePaymentMethod(settlePaymentChannel);

    // Parse the existing studentData JSON
    let studentDataObj: any = typeof invoice.studentData === 'string' 
      ? JSON.parse(invoice.studentData as string) 
      : invoice.studentData || {};

    if (invoice.paidAmount > 0 && oldMethod && oldMethod !== newMethod) {
      const mixNote = `DP via ${oldMethod}, Pelunasan via ${newMethod}`;
      const existingNotes = studentDataObj.notes || "";
      if (!existingNotes.includes(mixNote)) {
        studentDataObj.notes = existingNotes ? `${existingNotes} | ${mixNote}` : mixNote;
      }
    } else if (invoice.paidAmount === 0) {
      const mixNote = `Pembayaran via ${newMethod}`;
      const existingNotes = studentDataObj.notes || "";
      if (!existingNotes.includes(mixNote)) {
        studentDataObj.notes = existingNotes ? `${existingNotes} | ${mixNote}` : mixNote;
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: "PAID",
          paymentMethod: newMethod,
          paidAmount: invoice.totalAmount, // Fully paid
          studentData: studentDataObj,
        },
      });

      await tx.cashflow.create({
        data: {
          type: "INCOME",
          category: "PELUNASAN",
          amount: pelunasanAmount,
          description: `Pelunasan - ${studentName}`,
          invoiceId: invoice.id,
          recordedById: (session.user as any)?.id || null,
          branch: invoice.branch,
          paymentMethod: newMethod, // ✅ Permanently records CASH at time of settlement
        } as any
      });
    });

    revalidatePath("/admin/crm");
    return { success: true };
  } catch (err) {
    console.error("[settlePaymentOnSite]", err);
    return { error: "Terjadi kesalahan." };
  }
}

// ── 5. Submit Pelunasan Proof (Public) ───────────────────────────────────────
// Public pelunasan form is ALWAYS a bank transfer (student uploads proof image).
export async function submitPelunasanProof(invoiceId: string, proofUrl: string) {
  try {
    const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) return { error: "Invoice tidak ditemukan." };

    // Public pelunasan = always TRANSFER (student uploads bank transfer proof)
    const pelunasanMethod = "TRANSFER";

    // Set to WAITING_CONFIRMATION so CS can verify the pelunasan transfer
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        status: "WAITING_CONFIRMATION",
        paymentProof: proofUrl,
        paymentMethod: pelunasanMethod, // ✅ Stamp TRANSFER — public form is always bank transfer
      },
    });

    revalidatePath(`/pay/pelunasan/${invoice.invoiceNumber}`);
    return { success: true };
  } catch (err) {
    console.error("[submitPelunasanProof]", err);
    return { error: "Terjadi kesalahan." };
  }
}

// ── 6. Get Holiday Medical Data (Operations & Tutors) ────────────────────────
export async function getHolidayMedicalData() {
  try {
    const invoices = await prisma.invoice.findMany({
      where: {
        programName: { contains: "Holiday" },
        status: { in: ["PAID", "DP_PAID"] },
      },
      select: {
        invoiceNumber: true,
        programName: true,
        studentData: true,
      },
    });

    const medicalRecords = invoices
      .map((inv) => {
        const data = inv.studentData as any;
        if (!data) return null;

        return {
          invoiceNumber: inv.invoiceNumber,
          studentName: data.name || data.fullName || "Unknown",
          program: inv.programName,
          batch: data.gelombang || data.session || data.programBatch || "-",
          allergies: data.alergi || null,
          illnesses: data.penyakit || null,
        };
      })
      .filter((r) => r !== null) as {
      invoiceNumber: string;
      studentName: string;
      program: string;
      batch: string;
      allergies: string | null;
      illnesses: string | null;
    }[];

    return medicalRecords;
  } catch (error) {
    console.error("[getHolidayMedicalData] Error fetching medical data:", error);
    return [];
  }
}

export async function getMedicalMap(): Promise<Record<string, { alergi: string; penyakit: string }>> {
  const records = await getHolidayMedicalData();
  const map: Record<string, { alergi: string; penyakit: string }> = {};
  
  records.forEach((record) => {
    if (record.allergies || record.illnesses) {
      map[record.studentName.toLowerCase()] = {
        alergi: record.allergies || "",
        penyakit: record.illnesses || "",
      };
    }
  });
  
  return map;
}

