"use server";

import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { BranchLocation, LeadSource } from "@prisma/client";
import * as XLSX from "xlsx";
import { getBranchFilter } from "@/lib/actions/branch-actions";
import {
  BRANCH_DISPLAY_LABELS,
  EXPENSE_CATEGORY_LABELS,
  LEAD_SOURCE_LABELS,
  MONTH_FULL_LABELS,
  MONTH_SHORT_LABELS,
  calcSafeDeltaPct,
  getDefaultDashboardFilters,
  type BreakdownItem,
  type BranchFilterOption,
  type DashboardAnalyticsPayload,
  type DashboardFilterOptions,
  type DashboardFilters,
  type ExpenseCategoryRow,
  type ExpenseTransactionRow,
  type MonthlyPoint,
  type ProgramBreakdownRow,
} from "@/lib/dashboard-types";

// ── Security Gatekeeper ───────────────────────────────────────────────────────
async function assertSuperAdmin() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new Error("Sesi tidak valid. Silakan login kembali.");
  }
  if ((session.user.role as string) !== "SUPER_ADMIN") {
    throw new Error("Akses ditolak. Halaman ini khusus SUPER ADMIN.");
  }
  return session;
}

// ── Normalization Helpers ─────────────────────────────────────────────────────
function normalizeGender(raw?: string | null): "Laki-laki" | "Perempuan" | "Belum Diisi" {
  const clean = String(raw || "").trim().toLowerCase();
  if (!clean) return "Belum Diisi";
  if (
    clean === "l" ||
    clean === "m" ||
    clean.includes("laki") ||
    clean === "male" ||
    clean === "pria" ||
    clean === "cowok"
  ) {
    return "Laki-laki";
  }
  if (
    clean === "p" ||
    clean === "f" ||
    clean.includes("perempuan") ||
    clean === "female" ||
    clean === "wanita" ||
    clean === "cewek"
  ) {
    return "Perempuan";
  }
  return "Belum Diisi";
}

function normalizeProgramType(raw?: string | null): string {
  const trimmed = String(raw || "").trim().replace(/\s+/g, " ");
  if (!trimmed) return "Lainnya";
  const lower = trimmed.toLowerCase();

  if (lower === "regular" || lower === "reguler") return "Regular";
  if (lower === "fullday" || lower === "full day") return "Fullday";
  if (lower === "asrama" || lower === "camp" || lower === "english camp") return "Asrama";
  if (lower === "english on saturday" || lower === "eos") return "English on Saturday";
  if (lower === "efk") return "EFK";
  if (lower === "eft") return "EFT";
  if (lower === "private" || lower === "kelas private") return "Private";
  if (lower === "toefl" || lower === "toefl prep") return "TOEFL";
  if (lower === "membership") return "Membership";
  if (lower.includes("holiday kids") && lower.includes("fullday")) return "Holiday Kids - Fullday";
  if (lower.includes("holiday kids") && lower.includes("camp")) return "Holiday Kids - Camp";
  if (lower.includes("holiday teens") && lower.includes("fullday")) return "Holiday Teens - Fullday";
  if (lower.includes("holiday teens") && lower.includes("camp")) return "Holiday Teens - Camp";

  // Keep any new/custom program cleanly title-cased without dropping it
  return trimmed;
}

function normalizeDurationOption(raw?: string | null): string {
  const trimmed = String(raw || "").trim().replace(/\s+/g, " ");
  if (!trimmed) return "Belum Diisi";
  const upper = trimmed.toUpperCase().replace(/\s+/g, "_");

  if (upper === "1_WEEK" || upper === "1_MINGGU") return "1 Minggu";
  if (upper === "2_WEEKS" || upper === "2_MINGGU") return "2 Minggu";
  if (upper === "3_WEEKS" || upper === "3_MINGGU") return "3 Minggu";
  if (upper === "4_WEEKS" || upper === "4_MINGGU") return "4 Minggu";
  if (upper === "1_MONTH" || upper === "1_BULAN") return "1 Bulan";
  if (upper === "2_MONTHS" || upper === "2_BULAN") return "2 Bulan";
  if (upper === "3_MONTHS" || upper === "3_BULAN") return "3 Bulan";
  if (upper === "4_MONTHS" || upper === "4_BULAN" || upper === "3_PLUS_1_BULAN") return "4 Bulan";
  if (upper === "6_MONTHS" || upper === "6_BULAN") return "6 Bulan";
  if (upper === "7_MONTHS" || upper === "7_BULAN" || upper === "6_PLUS_1_BULAN") return "7 Bulan";
  if (upper === "13_MONTHS" || upper === "13_BULAN" || upper === "12_PLUS_1_BULAN") return "13 Bulan";

  return trimmed;
}

function normalizeOccupation(raw?: string | null): string {
  const trimmed = String(raw || "").trim().replace(/\s+/g, " ");
  if (!trimmed) return "Belum Diisi";
  const lower = trimmed.toLowerCase();
  if (lower.includes("sekolah") || lower.includes("pelajar") || lower.includes("sd") || lower.includes("smp") || lower.includes("sma")) {
    return "Sekolah / Pelajar";
  }
  if (lower.includes("kuliah") || lower.includes("mahasiswa")) return "Kuliah / Mahasiswa";
  if (lower.includes("bekerja") || lower.includes("karyawan") || lower.includes("kerja") || lower.includes("pegawai")) {
    return "Bekerja";
  }
  if (lower.includes("mencari pekerjaan") || lower.includes("job")) return "Mencari Pekerjaan";
  return trimmed;
}

function sanitizePhoneKey(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length < 8) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

function sanitizeFilters(input?: Partial<DashboardFilters>, defaultBranch?: BranchLocation): DashboardFilters {
  const defaults = getDefaultDashboardFilters();
  const year = Number.isFinite(Number(input?.year))
    ? Math.max(2020, Math.min(2100, Math.floor(Number(input?.year))))
    : defaults.year;
  let startMonth = Number.isFinite(Number(input?.startMonth))
    ? Math.max(1, Math.min(12, Math.floor(Number(input?.startMonth))))
    : 1;
  let endMonth = Number.isFinite(Number(input?.endMonth))
    ? Math.max(1, Math.min(12, Math.floor(Number(input?.endMonth))))
    : 12;
  if (startMonth > endMonth) {
    const tmp = startMonth;
    startMonth = endMonth;
    endMonth = tmp;
  }

  const validBranches: BranchFilterOption[] = ["ALL", "KARTASURA", "CABANG_2", "CABANG_3"];
  const branch: BranchFilterOption =
    input?.branch && validBranches.includes(input.branch)
      ? input.branch
      : defaultBranch
        ? (defaultBranch as BranchFilterOption)
        : "ALL";

  return {
    year,
    startMonth,
    endMonth,
    compareYoY: Boolean(input?.compareYoY),
    branch,
    programType: input?.programType || "ALL",
    gender: input?.gender || "ALL",
    durationOption: input?.durationOption || "ALL",
    studentStatus: input?.studentStatus || "ALL",
    leadSource: input?.leadSource || "ALL",
    dateBasis: input?.dateBasis === "START_DATE" ? "START_DATE" : "ENROLLMENT",
  };
}

function buildPeriodBounds(year: number, startMonth: number, endMonth: number) {
  const startDate = new Date(year, startMonth - 1, 1, 0, 0, 0, 0);
  const endDate = new Date(year, endMonth, 0, 23, 59, 59, 999);
  return { startDate, endDate };
}

interface RawEnrichedEnrollment {
  enrollmentId: string;
  userId: string;
  studentName: string;
  gender: "Laki-laki" | "Perempuan" | "Belum Diisi";
  occupation: string;
  branch: string;
  programType: string;
  durationOption: string;
  programBatch: string;
  enrollmentStatus: string;
  studentStatus: "NEW" | "REPEAT";
  createdAt: Date;
  startDate: Date;
  endDate: Date | null;
  basisMonth: number; // 1..12
  leadSource: string;
  discoverySource: string;
  revenueCategory: string;
  invoiceTotalAmount: number;
  invoicePaidAmount: number;
  invoiceOutstandingAR: number;
  invoiceManualDiscount: number;
  invoiceStatus: string;
}

interface PeriodAggregationResult {
  totalLeads: number;
  totalClosing: number;
  closingRate: number;
  totalEnrollments: number;
  newStudents: number;
  repeatStudents: number;
  grossRevenue: number;
  totalExpense: number;
  netProfit: number;
  profitMargin: number;
  totalInvoiceValue: number;
  totalOutstandingAR: number;
  totalManualDiscount: number;
  maleCount: number;
  femaleCount: number;
  unknownGenderCount: number;
  monthlyMap: Map<number, {
    leads: number;
    closing: number;
    enrollments: number;
    newStudents: number;
    repeatStudents: number;
    grossRevenue: number;
    totalExpense: number;
    netProfit: number;
  }>;
  enrichedEnrollments: RawEnrichedEnrollment[];
  programBreakdown: ProgramBreakdownRow[];
  genderBreakdown: BreakdownItem[];
  durationBreakdown: BreakdownItem[];
  studentStatusBreakdown: BreakdownItem[];
  occupationBreakdown: BreakdownItem[];
  leadSourceBreakdown: BreakdownItem[];
  discoverySourceBreakdown: BreakdownItem[];
  revenueCategoryBreakdown: BreakdownItem[];
  expenseByCategory: ExpenseCategoryRow[];
  expenseByPaymentMethod: BreakdownItem[];
  expenseTransactions: ExpenseTransactionRow[];
}

async function computePeriodAggregation(
  filters: DashboardFilters,
  targetYear: number,
  includeDetails: boolean
): Promise<PeriodAggregationResult> {
  const { startDate, endDate } = buildPeriodBounds(
    targetYear,
    filters.startMonth,
    filters.endMonth
  );

  const branchWhere =
    filters.branch !== "ALL" ? { branch: filters.branch as BranchLocation } : {};
  const leadSourceWhere =
    filters.leadSource !== "ALL" ? { source: filters.leadSource as LeadSource } : {};

  // Parallel DB queries for the target window
  const [
    leadsIn,
    leadsClosed,
    cashflows,
    periodInvoices,
    rawEnrollments,
  ] = await Promise.all([
    prisma.lead.findMany({
      where: {
        ...branchWhere,
        ...leadSourceWhere,
        createdAt: { gte: startDate, lte: endDate },
      },
      select: {
        id: true,
        source: true,
        discoverySource: true,
        revenueCategory: true,
        createdAt: true,
      },
    }),
    prisma.lead.findMany({
      where: {
        ...branchWhere,
        ...leadSourceWhere,
        status: "CLOSED_WON",
        updatedAt: { gte: startDate, lte: endDate },
      },
      select: { id: true, updatedAt: true },
    }),
    prisma.cashflow.findMany({
      where: {
        ...branchWhere,
        date: { gte: startDate, lte: endDate },
      },
      select: {
        id: true,
        type: true,
        category: true,
        amount: true,
        description: true,
        date: true,
        branch: true,
        paymentMethod: true,
        recordedBy: { select: { name: true } },
      },
      orderBy: { date: "desc" },
    }),
    prisma.invoice.findMany({
      where: {
        ...branchWhere,
        status: { not: "CANCELLED" },
        createdAt: { gte: startDate, lte: endDate },
      },
      select: {
        id: true,
        userId: true,
        leadId: true,
        programName: true,
        programType: true,
        durationOption: true,
        manualDiscount: true,
        totalAmount: true,
        paidAmount: true,
        status: true,
        studentData: true,
        createdAt: true,
        lead: {
          select: {
            whatsapp: true,
            source: true,
            discoverySource: true,
            revenueCategory: true,
          },
        },
      },
    }),
    prisma.enrollment.findMany({
      where: {
        ...(filters.dateBasis === "START_DATE"
          ? { startDate: { gte: startDate, lte: endDate } }
          : { createdAt: { gte: startDate, lte: endDate } }),
        user: {
          ...branchWhere,
        },
      },
      select: {
        id: true,
        userId: true,
        programType: true,
        durationOption: true,
        programBatch: true,
        batchSchedule: true,
        startDate: true,
        endDate: true,
        status: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            gender: true,
            occupation: true,
            branch: true,
            phoneNumber: true,
            discoverySource: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  // Deterministic NEW vs REPEAT calculation: fetch all-time enrollment history for users in this period
  const uniqueUserIds = Array.from(new Set(rawEnrollments.map((e) => e.userId)));
  const enrollmentOrderMap = new Map<string, number>();

  if (uniqueUserIds.length > 0) {
    const allHistory = await prisma.enrollment.findMany({
      where: { userId: { in: uniqueUserIds } },
      select: { id: true, userId: true, createdAt: true, startDate: true },
      orderBy: [{ createdAt: "asc" }, { startDate: "asc" }, { id: "asc" }],
    });
    const counterByUser = new Map<string, number>();
    for (const item of allHistory) {
      const nextOrd = (counterByUser.get(item.userId) || 0) + 1;
      counterByUser.set(item.userId, nextOrd);
      enrollmentOrderMap.set(item.id, nextOrd);
    }
  }

  // Fetch related invoices & leads for these students (for accurate per-enrollment revenue & lead source)
  const userPhones = Array.from(
    new Set(
      rawEnrollments
        .map((e) => e.user.phoneNumber)
        .filter((p): p is string => Boolean(p))
        .flatMap((p) => {
          const norm = sanitizePhoneKey(p);
          return norm
            ? [p, norm, norm.startsWith("62") ? `0${norm.slice(2)}` : ""]
            : [p];
        })
        .filter(Boolean)
    )
  );

  const [studentInvoices, relatedLeads] =
    uniqueUserIds.length > 0
      ? await Promise.all([
          prisma.invoice.findMany({
            where: {
              status: { not: "CANCELLED" },
              OR: [
                { userId: { in: uniqueUserIds } },
                ...(userPhones.length > 0
                  ? [{ lead: { whatsapp: { in: userPhones } } }]
                  : []),
              ],
            },
            select: {
              id: true,
              userId: true,
              programName: true,
              programType: true,
              totalAmount: true,
              paidAmount: true,
              manualDiscount: true,
              status: true,
              studentData: true,
              createdAt: true,
              lead: {
                select: {
                  whatsapp: true,
                  source: true,
                  discoverySource: true,
                  revenueCategory: true,
                },
              },
            },
            orderBy: { createdAt: "desc" },
          }),
          userPhones.length > 0
            ? prisma.lead.findMany({
                where: { whatsapp: { in: userPhones } },
                select: {
                  whatsapp: true,
                  source: true,
                  discoverySource: true,
                  revenueCategory: true,
                },
                orderBy: { createdAt: "desc" },
              })
            : Promise.resolve([]),
        ])
      : [[], []];

  // Index leads by normalized phone
  const leadByPhone = new Map<
    string,
    { source: string; discoverySource: string | null; revenueCategory: string | null }
  >();
  for (const l of relatedLeads) {
    const key = sanitizePhoneKey(l.whatsapp);
    if (key && !leadByPhone.has(key)) {
      leadByPhone.set(key, {
        source: l.source,
        discoverySource: l.discoverySource,
        revenueCategory: l.revenueCategory,
      });
    }
  }

  // Index invoices by userId and by normalized phone (tracking used invoice IDs to prevent double-counting)
  const invoicesByUserId = new Map<string, typeof studentInvoices>();
  const invoicesByPhone = new Map<string, typeof studentInvoices>();
  for (const inv of studentInvoices) {
    if (inv.userId) {
      const arr = invoicesByUserId.get(inv.userId) || [];
      arr.push(inv);
      invoicesByUserId.set(inv.userId, arr);
    }
    const phoneKey = sanitizePhoneKey(inv.lead?.whatsapp || (inv.studentData as any)?.whatsapp);
    if (phoneKey) {
      const arr = invoicesByPhone.get(phoneKey) || [];
      arr.push(inv);
      invoicesByPhone.set(phoneKey, arr);
    }
  }

  const usedInvoiceIds = new Set<string>();
  const enrichedEnrollments: RawEnrichedEnrollment[] = [];

  for (const enr of rawEnrollments) {
    const normProgram = normalizeProgramType(enr.programType);
    const normDuration = normalizeDurationOption(enr.durationOption);
    const normGender = normalizeGender(enr.user.gender);
    const normOccupation = normalizeOccupation(enr.user.occupation);
    const ord = enrollmentOrderMap.get(enr.id) || 1;
    const studentStatus: "NEW" | "REPEAT" = ord <= 1 ? "NEW" : "REPEAT";
    const phoneKey = sanitizePhoneKey(enr.user.phoneNumber);

    // Match best unused invoice for this enrollment
    const userInvs = invoicesByUserId.get(enr.userId) || [];
    const phoneInvs = phoneKey ? invoicesByPhone.get(phoneKey) || [] : [];
    const candidateInvs = [...userInvs, ...phoneInvs].filter(
      (inv) => !usedInvoiceIds.has(inv.id)
    );

    const matchedInvoice =
      candidateInvs.find((inv) => {
        const invProg = normalizeProgramType(inv.programType || inv.programName);
        return (
          invProg === normProgram ||
          inv.programName.toLowerCase().includes(normProgram.toLowerCase())
        );
      }) ||
      (userInvs.find((inv) => !usedInvoiceIds.has(inv.id)) ?? null);

    if (matchedInvoice) {
      usedInvoiceIds.add(matchedInvoice.id);
    }

    const fallbackLead = phoneKey ? leadByPhone.get(phoneKey) : undefined;
    const leadSourceRaw = matchedInvoice?.lead?.source || fallbackLead?.source || "ORGANIC";
    const discoverySourceRaw =
      enr.user.discoverySource ||
      matchedInvoice?.lead?.discoverySource ||
      fallbackLead?.discoverySource ||
      "Belum Diisi";
    const revenueCategoryRaw =
      matchedInvoice?.lead?.revenueCategory ||
      fallbackLead?.revenueCategory ||
      (studentStatus === "REPEAT" ? "Repeat Order" : "CS - New");

    // Apply Enrollment-scoped filters
    if (filters.programType !== "ALL" && normProgram !== filters.programType) continue;
    if (filters.gender !== "ALL" && normGender !== filters.gender) continue;
    if (filters.durationOption !== "ALL" && normDuration !== filters.durationOption) continue;
    if (filters.studentStatus !== "ALL" && studentStatus !== filters.studentStatus) continue;
    if (filters.leadSource !== "ALL" && leadSourceRaw !== filters.leadSource) continue;

    // Resolve gender fallback from invoice JSON if User.gender was empty
    const resolvedGender =
      normGender !== "Belum Diisi"
        ? normGender
        : normalizeGender((matchedInvoice?.studentData as any)?.gender);

    if (filters.gender !== "ALL" && resolvedGender !== filters.gender) continue;

    const basisDate = filters.dateBasis === "START_DATE" ? enr.startDate : enr.createdAt;
    const basisMonth = basisDate.getMonth() + 1;

    const invTotal = matchedInvoice?.totalAmount || 0;
    const invPaid = matchedInvoice?.paidAmount || 0;
    const invAR =
      matchedInvoice && matchedInvoice.status !== "PAID"
        ? Math.max(0, invTotal - invPaid)
        : 0;
    const invDiscount = matchedInvoice?.manualDiscount || 0;

    enrichedEnrollments.push({
      enrollmentId: enr.id,
      userId: enr.userId,
      studentName: enr.user.name,
      gender: resolvedGender,
      occupation: normOccupation,
      branch: enr.user.branch,
      programType: normProgram,
      durationOption: normDuration,
      programBatch: enr.programBatch || enr.batchSchedule || "-",
      enrollmentStatus: enr.status,
      studentStatus,
      createdAt: enr.createdAt,
      startDate: enr.startDate,
      endDate: enr.endDate,
      basisMonth,
      leadSource: leadSourceRaw,
      discoverySource: discoverySourceRaw,
      revenueCategory: revenueCategoryRaw,
      invoiceTotalAmount: invTotal,
      invoicePaidAmount: invPaid,
      invoiceOutstandingAR: invAR,
      invoiceManualDiscount: invDiscount,
      invoiceStatus: matchedInvoice?.status || "-",
    });
  }

  // Initialize Monthly Map for [startMonth..endMonth]
  const monthlyMap = new Map<
    number,
    {
      leads: number;
      closing: number;
      enrollments: number;
      newStudents: number;
      repeatStudents: number;
      grossRevenue: number;
      totalExpense: number;
      netProfit: number;
    }
  >();
  for (let m = filters.startMonth; m <= filters.endMonth; m++) {
    monthlyMap.set(m, {
      leads: 0,
      closing: 0,
      enrollments: 0,
      newStudents: 0,
      repeatStudents: 0,
      grossRevenue: 0,
      totalExpense: 0,
      netProfit: 0,
    });
  }

  for (const l of leadsIn) {
    const m = l.createdAt.getMonth() + 1;
    const bucket = monthlyMap.get(m);
    if (bucket) bucket.leads += 1;
  }
  for (const lc of leadsClosed) {
    const m = lc.updatedAt.getMonth() + 1;
    const bucket = monthlyMap.get(m);
    if (bucket) bucket.closing += 1;
  }

  // Cash-basis Financials from Cashflow (consistent with Finance page)
  let grossRevenue = 0;
  let totalExpense = 0;
  const expenseCatMap = new Map<string, { amount: number; count: number }>();
  const expenseMethodMap = new Map<string, { amount: number; count: number }>();
  const expenseTransactions: ExpenseTransactionRow[] = [];

  for (const cf of cashflows) {
    const m = cf.date.getMonth() + 1;
    const bucket = monthlyMap.get(m);
    if (cf.type === "INCOME") {
      grossRevenue += cf.amount;
      if (bucket) bucket.grossRevenue += cf.amount;
    } else if (cf.type === "EXPENSE") {
      totalExpense += cf.amount;
      if (bucket) bucket.totalExpense += cf.amount;

      const catEntry = expenseCatMap.get(cf.category) || { amount: 0, count: 0 };
      catEntry.amount += cf.amount;
      catEntry.count += 1;
      expenseCatMap.set(cf.category, catEntry);

      const methodKey = (cf.paymentMethod || "LAINNYA").toUpperCase();
      const methodEntry = expenseMethodMap.get(methodKey) || { amount: 0, count: 0 };
      methodEntry.amount += cf.amount;
      methodEntry.count += 1;
      expenseMethodMap.set(methodKey, methodEntry);

      if (includeDetails) {
        expenseTransactions.push({
          id: cf.id,
          date: cf.date.toISOString(),
          category: cf.category,
          categoryLabel: EXPENSE_CATEGORY_LABELS[cf.category] || cf.category,
          branch: cf.branch,
          branchLabel: BRANCH_DISPLAY_LABELS[cf.branch] || cf.branch,
          paymentMethod: cf.paymentMethod || "-",
          description: cf.description,
          amount: cf.amount,
          recordedByName: cf.recordedBy?.name || "Sistem",
        });
      }
    }
  }

  // Invoice-basis totals (filter-aware when enrollment/program/gender/leadSource filter is applied)
  let totalInvoiceValue = 0;
  let totalOutstandingAR = 0;
  let totalManualDiscount = 0;

  const hasDemogFilter =
    filters.programType !== "ALL" ||
    filters.gender !== "ALL" ||
    filters.durationOption !== "ALL" ||
    filters.studentStatus !== "ALL" ||
    filters.leadSource !== "ALL";

  if (hasDemogFilter) {
    for (const enr of enrichedEnrollments) {
      totalInvoiceValue += enr.invoiceTotalAmount;
      totalOutstandingAR += enr.invoiceOutstandingAR;
      totalManualDiscount += enr.invoiceManualDiscount;
    }
  } else {
    for (const inv of periodInvoices) {
      totalInvoiceValue += inv.totalAmount || 0;
      if (inv.status !== "PAID" && inv.status !== "CANCELLED") {
        totalOutstandingAR += Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0));
      }
      totalManualDiscount += inv.manualDiscount || 0;
    }
  }

  // Enrollment aggregations
  let newStudents = 0;
  let repeatStudents = 0;
  let maleCount = 0;
  let femaleCount = 0;
  let unknownGenderCount = 0;

  const programMap = new Map<
    string,
    {
      total: number;
      male: number;
      female: number;
      unknownGender: number;
      newStudents: number;
      repeatStudents: number;
      revenue: number;
      invoiceTotal: number;
      manualDiscount: number;
    }
  >();
  const durationMap = new Map<string, number>();
  const occupationMap = new Map<string, number>();

  for (const enr of enrichedEnrollments) {
    const bucket = monthlyMap.get(enr.basisMonth);
    if (bucket) {
      bucket.enrollments += 1;
      if (enr.studentStatus === "NEW") bucket.newStudents += 1;
      else bucket.repeatStudents += 1;
    }

    if (enr.studentStatus === "NEW") newStudents += 1;
    else repeatStudents += 1;

    if (enr.gender === "Laki-laki") maleCount += 1;
    else if (enr.gender === "Perempuan") femaleCount += 1;
    else unknownGenderCount += 1;

    const pEntry = programMap.get(enr.programType) || {
      total: 0,
      male: 0,
      female: 0,
      unknownGender: 0,
      newStudents: 0,
      repeatStudents: 0,
      revenue: 0,
      invoiceTotal: 0,
      manualDiscount: 0,
    };
    pEntry.total += 1;
    if (enr.gender === "Laki-laki") pEntry.male += 1;
    else if (enr.gender === "Perempuan") pEntry.female += 1;
    else pEntry.unknownGender += 1;
    if (enr.studentStatus === "NEW") pEntry.newStudents += 1;
    else pEntry.repeatStudents += 1;
    pEntry.revenue += enr.invoicePaidAmount;
    pEntry.invoiceTotal += enr.invoiceTotalAmount;
    pEntry.manualDiscount += enr.invoiceManualDiscount;
    programMap.set(enr.programType, pEntry);

    durationMap.set(enr.durationOption, (durationMap.get(enr.durationOption) || 0) + 1);
    occupationMap.set(enr.occupation, (occupationMap.get(enr.occupation) || 0) + 1);
  }

  for (const bucket of monthlyMap.values()) {
    bucket.netProfit = bucket.grossRevenue - bucket.totalExpense;
  }

  const totalEnrollments = enrichedEnrollments.length;
  const totalLeads = leadsIn.length;
  const totalClosing = leadsClosed.length;
  const closingRate = totalLeads > 0 ? (totalClosing / totalLeads) * 100 : 0;
  const netProfit = grossRevenue - totalExpense;
  const profitMargin = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;

  // Build sorted Breakdown arrays
  const programBreakdown: ProgramBreakdownRow[] = Array.from(programMap.entries())
    .map(([programType, stats]) => ({
      programType,
      ...stats,
      sharePercent: totalEnrollments > 0 ? (stats.total / totalEnrollments) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const genderBreakdown: BreakdownItem[] = [
    {
      label: "Laki-laki",
      count: maleCount,
      sharePercent: totalEnrollments > 0 ? (maleCount / totalEnrollments) * 100 : 0,
    },
    {
      label: "Perempuan",
      count: femaleCount,
      sharePercent: totalEnrollments > 0 ? (femaleCount / totalEnrollments) * 100 : 0,
    },
    {
      label: "Belum Diisi",
      count: unknownGenderCount,
      sharePercent: totalEnrollments > 0 ? (unknownGenderCount / totalEnrollments) * 100 : 0,
    },
  ];

  const durationBreakdown: BreakdownItem[] = Array.from(durationMap.entries())
    .map(([label, count]) => ({
      label,
      count,
      sharePercent: totalEnrollments > 0 ? (count / totalEnrollments) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const studentStatusBreakdown: BreakdownItem[] = [
    {
      label: "Siswa Baru",
      count: newStudents,
      sharePercent: totalEnrollments > 0 ? (newStudents / totalEnrollments) * 100 : 0,
    },
    {
      label: "Repeat Order",
      count: repeatStudents,
      sharePercent: totalEnrollments > 0 ? (repeatStudents / totalEnrollments) * 100 : 0,
    },
  ];

  const occupationBreakdown: BreakdownItem[] = Array.from(occupationMap.entries())
    .map(([label, count]) => ({
      label,
      count,
      sharePercent: totalEnrollments > 0 ? (count / totalEnrollments) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // Lead source, discoverySource & revenueCategory breakdowns from leadsIn
  const leadSourceMap = new Map<string, number>();
  const discoveryMap = new Map<string, number>();
  const revCatMap = new Map<string, number>();

  for (const l of leadsIn) {
    const srcLabel = LEAD_SOURCE_LABELS[l.source] || l.source;
    leadSourceMap.set(srcLabel, (leadSourceMap.get(srcLabel) || 0) + 1);

    const disc = String(l.discoverySource || "").trim() || "Tidak Tercatat";
    discoveryMap.set(disc, (discoveryMap.get(disc) || 0) + 1);

    const rCat = String(l.revenueCategory || "").trim() || "Belum Dikategorikan";
    revCatMap.set(rCat, (revCatMap.get(rCat) || 0) + 1);
  }

  const leadSourceBreakdown: BreakdownItem[] = Array.from(leadSourceMap.entries())
    .map(([label, count]) => ({
      label,
      count,
      sharePercent: totalLeads > 0 ? (count / totalLeads) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const discoverySourceBreakdown: BreakdownItem[] = Array.from(discoveryMap.entries())
    .map(([label, count]) => ({
      label,
      count,
      sharePercent: totalLeads > 0 ? (count / totalLeads) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const revenueCategoryBreakdown: BreakdownItem[] = Array.from(revCatMap.entries())
    .map(([label, count]) => ({
      label,
      count,
      sharePercent: totalLeads > 0 ? (count / totalLeads) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // Expense category & payment method breakdowns
  const expenseByCategory: ExpenseCategoryRow[] = Array.from(expenseCatMap.entries())
    .map(([category, info]) => ({
      category,
      label: EXPENSE_CATEGORY_LABELS[category] || category,
      amount: info.amount,
      count: info.count,
      sharePercent: totalExpense > 0 ? (info.amount / totalExpense) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const expenseByPaymentMethod: BreakdownItem[] = Array.from(expenseMethodMap.entries())
    .map(([label, info]) => ({
      label,
      count: info.count,
      amount: info.amount,
      sharePercent: totalExpense > 0 ? (info.amount / totalExpense) * 100 : 0,
    }))
    .sort((a, b) => (b.amount || 0) - (a.amount || 0));

  return {
    totalLeads,
    totalClosing,
    closingRate,
    totalEnrollments,
    newStudents,
    repeatStudents,
    grossRevenue,
    totalExpense,
    netProfit,
    profitMargin,
    totalInvoiceValue,
    totalOutstandingAR,
    totalManualDiscount,
    maleCount,
    femaleCount,
    unknownGenderCount,
    monthlyMap,
    enrichedEnrollments,
    programBreakdown,
    genderBreakdown,
    durationBreakdown,
    studentStatusBreakdown,
    occupationBreakdown,
    leadSourceBreakdown,
    discoverySourceBreakdown,
    revenueCategoryBreakdown,
    expenseByCategory,
    expenseByPaymentMethod,
    expenseTransactions,
  };
}

async function fetchDynamicFilterOptions(): Promise<DashboardFilterOptions> {
  const [distinctEnrollPrograms, distinctDurations, minMaxEnroll, minMaxCashflow] =
    await Promise.all([
      prisma.enrollment.findMany({
        select: { programType: true },
        distinct: ["programType"],
      }),
      prisma.enrollment.findMany({
        select: { durationOption: true },
        distinct: ["durationOption"],
      }),
      prisma.enrollment.aggregate({
        _min: { createdAt: true, startDate: true },
        _max: { createdAt: true, startDate: true },
      }),
      prisma.cashflow.aggregate({
        _min: { date: true },
        _max: { date: true },
      }),
    ]);

  const currentYear = new Date().getFullYear();
  const yearSet = new Set<number>([currentYear, currentYear - 1]);
  const datesToCheck = [
    minMaxEnroll._min.createdAt,
    minMaxEnroll._min.startDate,
    minMaxEnroll._max.createdAt,
    minMaxEnroll._max.startDate,
    minMaxCashflow._min.date,
    minMaxCashflow._max.date,
  ];
  let minY = currentYear - 1;
  let maxY = currentYear;
  for (const d of datesToCheck) {
    if (d) {
      const y = d.getFullYear();
      if (y >= 2020 && y <= currentYear + 2) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  for (let y = minY; y <= maxY; y++) {
    yearSet.add(y);
  }

  const programSet = new Set<string>();
  for (const p of distinctEnrollPrograms) {
    if (p.programType) programSet.add(normalizeProgramType(p.programType));
  }

  const durationSet = new Set<string>();
  for (const d of distinctDurations) {
    if (d.durationOption) durationSet.add(normalizeDurationOption(d.durationOption));
  }

  return {
    years: Array.from(yearSet).sort((a, b) => b - a),
    programTypes: Array.from(programSet).sort((a, b) => a.localeCompare(b)),
    durationOptions: Array.from(durationSet).sort((a, b) => a.localeCompare(b)),
  };
}

// ── 1. Primary Comprehensive Dashboard Data Action ────────────────────────────
export async function getComprehensiveDashboardData(
  rawFilters?: Partial<DashboardFilters>
): Promise<{ success?: boolean; data?: DashboardAnalyticsPayload; error?: string }> {
  try {
    await assertSuperAdmin();
    // Respect branch cookie only if caller didn't pass explicit branch choice
    const branchCookie = await getBranchFilter();
    const filters = sanitizeFilters(
      rawFilters,
      rawFilters?.branch ? undefined : (branchCookie.branch as BranchLocation)
    );

    const [currentAgg, prevAgg, filterOptions] = await Promise.all([
      computePeriodAggregation(filters, filters.year, true),
      filters.compareYoY
        ? computePeriodAggregation(filters, filters.year - 1, false)
        : Promise.resolve(null),
      fetchDynamicFilterOptions(),
    ]);

    const monthlySeries: MonthlyPoint[] = [];
    for (let m = filters.startMonth; m <= filters.endMonth; m++) {
      const cur = currentAgg.monthlyMap.get(m)!;
      const prev = prevAgg?.monthlyMap.get(m);
      monthlySeries.push({
        month: m,
        label: MONTH_SHORT_LABELS[m - 1],
        fullLabel: MONTH_FULL_LABELS[m - 1],
        leads: cur.leads,
        closing: cur.closing,
        closingRate: cur.leads > 0 ? Math.round((cur.closing / cur.leads) * 1000) / 10 : 0,
        enrollments: cur.enrollments,
        newStudents: cur.newStudents,
        repeatStudents: cur.repeatStudents,
        grossRevenue: cur.grossRevenue,
        totalExpense: cur.totalExpense,
        netProfit: cur.netProfit,
        profitMargin:
          cur.grossRevenue > 0
            ? Math.round((cur.netProfit / cur.grossRevenue) * 1000) / 10
            : 0,
        ...(prevAgg && prev
          ? {
              prevGrossRevenue: prev.grossRevenue,
              prevTotalExpense: prev.totalExpense,
              prevNetProfit: prev.netProfit,
              prevEnrollments: prev.enrollments,
              prevLeads: prev.leads,
              prevClosing: prev.closing,
            }
          : {}),
      });
    }

    const hasEnrollmentScopedFilter =
      filters.programType !== "ALL" ||
      filters.gender !== "ALL" ||
      filters.durationOption !== "ALL" ||
      filters.studentStatus !== "ALL" ||
      filters.leadSource !== "ALL";

    const payload: DashboardAnalyticsPayload = {
      appliedFilters: filters,
      hasEnrollmentScopedFilter,
      kpi: {
        totalLeads: currentAgg.totalLeads,
        totalClosing: currentAgg.totalClosing,
        closingRate: Math.round(currentAgg.closingRate * 10) / 10,
        totalEnrollments: currentAgg.totalEnrollments,
        newStudents: currentAgg.newStudents,
        repeatStudents: currentAgg.repeatStudents,
        grossRevenue: currentAgg.grossRevenue,
        totalExpense: currentAgg.totalExpense,
        netProfit: currentAgg.netProfit,
        profitMargin: Math.round(currentAgg.profitMargin * 10) / 10,
        totalInvoiceValue: currentAgg.totalInvoiceValue,
        totalOutstandingAR: currentAgg.totalOutstandingAR,
        totalManualDiscount: currentAgg.totalManualDiscount,
        maleCount: currentAgg.maleCount,
        femaleCount: currentAgg.femaleCount,
        unknownGenderCount: currentAgg.unknownGenderCount,
        ...(prevAgg
          ? {
              yoy: {
                prevYear: filters.year - 1,
                prevLeads: prevAgg.totalLeads,
                prevClosing: prevAgg.totalClosing,
                prevEnrollments: prevAgg.totalEnrollments,
                prevGrossRevenue: prevAgg.grossRevenue,
                prevTotalExpense: prevAgg.totalExpense,
                prevNetProfit: prevAgg.netProfit,
                leadsDeltaPct: calcSafeDeltaPct(currentAgg.totalLeads, prevAgg.totalLeads),
                closingDeltaPct: calcSafeDeltaPct(currentAgg.totalClosing, prevAgg.totalClosing),
                enrollmentsDeltaPct: calcSafeDeltaPct(
                  currentAgg.totalEnrollments,
                  prevAgg.totalEnrollments
                ),
                grossRevenueDeltaPct: calcSafeDeltaPct(
                  currentAgg.grossRevenue,
                  prevAgg.grossRevenue
                ),
                totalExpenseDeltaPct: calcSafeDeltaPct(
                  currentAgg.totalExpense,
                  prevAgg.totalExpense
                ),
                netProfitDeltaPct: calcSafeDeltaPct(currentAgg.netProfit, prevAgg.netProfit),
              },
            }
          : {}),
      },
      monthlySeries,
      programBreakdown: currentAgg.programBreakdown,
      genderBreakdown: currentAgg.genderBreakdown,
      durationBreakdown: currentAgg.durationBreakdown,
      studentStatusBreakdown: currentAgg.studentStatusBreakdown,
      occupationBreakdown: currentAgg.occupationBreakdown,
      leadSourceBreakdown: currentAgg.leadSourceBreakdown,
      discoverySourceBreakdown: currentAgg.discoverySourceBreakdown,
      revenueCategoryBreakdown: currentAgg.revenueCategoryBreakdown,
      expenseByCategory: currentAgg.expenseByCategory,
      expenseByPaymentMethod: currentAgg.expenseByPaymentMethod,
      // Limit UI table to 200 latest expense rows for snappy rendering; Excel export includes 100%
      expenseTransactions: currentAgg.expenseTransactions.slice(0, 200),
      filterOptions,
    };

    return { success: true, data: payload };
  } catch (error: any) {
    console.error("[getComprehensiveDashboardData] Error:", error);
    return {
      error: error?.message || "Terjadi kesalahan saat memuat data Dashboard Bisnis.",
    };
  }
}

// ── 2. 4-Sheet Excel Export Action (.xlsx) ────────────────────────────────────
export async function exportComprehensiveDashboardData(
  rawFilters?: Partial<DashboardFilters>
): Promise<{ success?: boolean; file?: string; filename?: string; error?: string }> {
  try {
    await assertSuperAdmin();
    const filters = sanitizeFilters(rawFilters);

    const [currentAgg, prevAgg] = await Promise.all([
      computePeriodAggregation(filters, filters.year, true),
      filters.compareYoY
        ? computePeriodAggregation(filters, filters.year - 1, false)
        : Promise.resolve(null),
    ]);

    const formatDateID = (d: Date | string | null | undefined) => {
      if (!d) return "-";
      return new Date(d).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    };

    const wb = XLSX.utils.book_new();

    // =========================================================================
    // SHEET 1: Ringkasan_Bulanan
    // =========================================================================
    const sheet1Rows: Record<string, any>[] = [];
    for (let m = filters.startMonth; m <= filters.endMonth; m++) {
      const cur = currentAgg.monthlyMap.get(m)!;
      const prev = prevAgg?.monthlyMap.get(m);
      const closingRate = cur.leads > 0 ? Number(((cur.closing / cur.leads) * 100).toFixed(1)) : 0;
      const margin =
        cur.grossRevenue > 0 ? Number(((cur.netProfit / cur.grossRevenue) * 100).toFixed(1)) : 0;

      const row: Record<string, any> = {
        Bulan: `${MONTH_FULL_LABELS[m - 1]} ${filters.year}`,
        Leads: cur.leads,
        Closing: cur.closing,
        "Closing Rate (%)": closingRate,
        "Total Pendaftar": cur.enrollments,
        "Siswa Baru": cur.newStudents,
        "Repeat Order": cur.repeatStudents,
        "Pendapatan Kotor (Rp)": cur.grossRevenue,
        "Pengeluaran (Rp)": cur.totalExpense,
        "Pendapatan Bersih (Rp)": cur.netProfit,
        "Margin (%)": margin,
      };

      if (prevAgg && prev) {
        const revGrowth = calcSafeDeltaPct(cur.grossRevenue, prev.grossRevenue);
        const profitGrowth = calcSafeDeltaPct(cur.netProfit, prev.netProfit);
        const enrGrowth = calcSafeDeltaPct(cur.enrollments, prev.enrollments);
        row[`Pendapatan Kotor ${filters.year - 1} (Rp)`] = prev.grossRevenue;
        row["Growth Pendapatan (%)"] = revGrowth !== null ? revGrowth : "-";
        row[`Pendapatan Bersih ${filters.year - 1} (Rp)`] = prev.netProfit;
        row["Growth Profit (%)"] = profitGrowth !== null ? profitGrowth : "-";
        row[`Pendaftar ${filters.year - 1}`] = prev.enrollments;
        row["Growth Pendaftar (%)"] = enrGrowth !== null ? enrGrowth : "-";
      }

      sheet1Rows.push(row);
    }

    // TOTAL Row for Sheet 1
    const totalRow1: Record<string, any> = {
      Bulan: "TOTAL",
      Leads: currentAgg.totalLeads,
      Closing: currentAgg.totalClosing,
      "Closing Rate (%)": Number(currentAgg.closingRate.toFixed(1)),
      "Total Pendaftar": currentAgg.totalEnrollments,
      "Siswa Baru": currentAgg.newStudents,
      "Repeat Order": currentAgg.repeatStudents,
      "Pendapatan Kotor (Rp)": currentAgg.grossRevenue,
      "Pengeluaran (Rp)": currentAgg.totalExpense,
      "Pendapatan Bersih (Rp)": currentAgg.netProfit,
      "Margin (%)": Number(currentAgg.profitMargin.toFixed(1)),
    };
    if (prevAgg) {
      const revG = calcSafeDeltaPct(currentAgg.grossRevenue, prevAgg.grossRevenue);
      const profG = calcSafeDeltaPct(currentAgg.netProfit, prevAgg.netProfit);
      const enrG = calcSafeDeltaPct(currentAgg.totalEnrollments, prevAgg.totalEnrollments);
      totalRow1[`Pendapatan Kotor ${filters.year - 1} (Rp)`] = prevAgg.grossRevenue;
      totalRow1["Growth Pendapatan (%)"] = revG !== null ? revG : "-";
      totalRow1[`Pendapatan Bersih ${filters.year - 1} (Rp)`] = prevAgg.netProfit;
      totalRow1["Growth Profit (%)"] = profG !== null ? profG : "-";
      totalRow1[`Pendaftar ${filters.year - 1}`] = prevAgg.totalEnrollments;
      totalRow1["Growth Pendaftar (%)"] = enrG !== null ? enrG : "-";
    }
    sheet1Rows.push(totalRow1);

    const ws1 = XLSX.utils.json_to_sheet(sheet1Rows);
    ws1["!cols"] = Object.keys(sheet1Rows[0]).map((k) => ({
      wch: Math.max(k.length + 4, 18),
    }));
    XLSX.utils.book_append_sheet(wb, ws1, "Ringkasan_Bulanan");

    // =========================================================================
    // SHEET 2: Program_dan_Gender (Program Matrix + Duration Summary)
    // =========================================================================
    const sheet2Aoa: any[][] = [
      [
        "Program",
        "Laki-laki",
        "Perempuan",
        "Belum Diisi",
        "Total Pendaftar",
        "Porsi (%)",
        "Siswa Baru",
        "Repeat Order",
        "Total Tagihan Invoice (Rp)",
        "Total Diskon Manual (Rp)",
      ],
    ];

    let sumInvProgram = 0;
    let sumDiscProgram = 0;
    for (const p of currentAgg.programBreakdown) {
      sumInvProgram += p.invoiceTotal;
      sumDiscProgram += p.manualDiscount;
      sheet2Aoa.push([
        p.programType,
        p.male,
        p.female,
        p.unknownGender,
        p.total,
        Number(p.sharePercent.toFixed(1)),
        p.newStudents,
        p.repeatStudents,
        p.invoiceTotal,
        p.manualDiscount,
      ]);
    }
    sheet2Aoa.push([
      "TOTAL",
      currentAgg.maleCount,
      currentAgg.femaleCount,
      currentAgg.unknownGenderCount,
      currentAgg.totalEnrollments,
      currentAgg.totalEnrollments > 0 ? 100 : 0,
      currentAgg.newStudents,
      currentAgg.repeatStudents,
      sumInvProgram,
      sumDiscProgram,
    ]);

    // Mini Table: Ringkasan Durasi below
    sheet2Aoa.push([]);
    sheet2Aoa.push(["RINGKASAN DURASI PROGRAM"]);
    sheet2Aoa.push(["Durasi", "Total Pendaftar", "Porsi (%)"]);
    for (const d of currentAgg.durationBreakdown) {
      sheet2Aoa.push([d.label, d.count, Number(d.sharePercent.toFixed(1))]);
    }
    sheet2Aoa.push([
      "TOTAL",
      currentAgg.totalEnrollments,
      currentAgg.totalEnrollments > 0 ? 100 : 0,
    ]);

    const ws2 = XLSX.utils.aoa_to_sheet(sheet2Aoa);
    ws2["!cols"] = [
      { wch: 28 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 16 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 26 },
      { wch: 24 },
    ];
    XLSX.utils.book_append_sheet(wb, ws2, "Program_dan_Gender");

    // =========================================================================
    // SHEET 3: Rincian_Pengeluaran (Category Summary + All Expense Transactions)
    // =========================================================================
    const sheet3Aoa: any[][] = [
      ["REKAP PENGELUARAN PER KATEGORI"],
      ["Kategori", "Jumlah Transaksi", "Total Nominal (Rp)", "Porsi (%)"],
    ];
    for (const cat of currentAgg.expenseByCategory) {
      sheet3Aoa.push([
        cat.label,
        cat.count,
        cat.amount,
        Number(cat.sharePercent.toFixed(1)),
      ]);
    }
    sheet3Aoa.push([
      "TOTAL PENGELUARAN",
      currentAgg.expenseTransactions.length,
      currentAgg.totalExpense,
      currentAgg.totalExpense > 0 ? 100 : 0,
    ]);

    sheet3Aoa.push([]);
    sheet3Aoa.push(["RINCIAN TRANSAKSI PENGELUARAN"]);
    sheet3Aoa.push([
      "Tanggal",
      "Cabang",
      "Kategori",
      "Metode Pembayaran",
      "Deskripsi",
      "Nominal (Rp)",
    ]);
    for (const tx of currentAgg.expenseTransactions) {
      sheet3Aoa.push([
        formatDateID(tx.date),
        tx.branchLabel,
        tx.categoryLabel,
        tx.paymentMethod,
        tx.description,
        tx.amount,
      ]);
    }

    const ws3 = XLSX.utils.aoa_to_sheet(sheet3Aoa);
    ws3["!cols"] = [
      { wch: 24 },
      { wch: 18 },
      { wch: 22 },
      { wch: 20 },
      { wch: 44 },
      { wch: 18 },
    ];
    XLSX.utils.book_append_sheet(wb, ws3, "Rincian_Pengeluaran");

    // =========================================================================
    // SHEET 4: Data_Pendaftar (Pivot-Table Ready — ZERO Sensitive Data)
    // =========================================================================
    const sheet4Rows =
      currentAgg.enrichedEnrollments.length > 0
        ? currentAgg.enrichedEnrollments.map((enr) => ({
            "Tanggal Daftar": formatDateID(enr.createdAt),
            "Tanggal Mulai": formatDateID(enr.startDate),
            "Tanggal Selesai": formatDateID(enr.endDate),
            "Nama Siswa": enr.studentName,
            Gender: enr.gender,
            Pekerjaan: enr.occupation,
            Cabang: BRANCH_DISPLAY_LABELS[enr.branch] || enr.branch,
            Program: enr.programType,
            Durasi: enr.durationOption,
            Batch: enr.programBatch,
            "Status Enrollment": enr.enrollmentStatus,
            "Status Siswa": enr.studentStatus === "NEW" ? "Baru" : "Repeat",
            "Sumber Lead": LEAD_SOURCE_LABELS[enr.leadSource] || enr.leadSource,
            "Discovery Source": enr.discoverySource,
            "Revenue Category": enr.revenueCategory,
            "Total Tagihan Invoice (Rp)": enr.invoiceTotalAmount,
            "Sudah Dibayar (Rp)": enr.invoicePaidAmount,
            "Sisa Piutang (Rp)": enr.invoiceOutstandingAR,
            "Diskon Manual (Rp)": enr.invoiceManualDiscount,
            "Status Invoice": enr.invoiceStatus,
          }))
        : [
            {
              "Tanggal Daftar": "-",
              "Tanggal Mulai": "-",
              "Tanggal Selesai": "-",
              "Nama Siswa": "Tidak ada data pendaftar pada filter ini",
              Gender: "-",
              Pekerjaan: "-",
              Cabang: "-",
              Program: "-",
              Durasi: "-",
              Batch: "-",
              "Status Enrollment": "-",
              "Status Siswa": "-",
              "Sumber Lead": "-",
              "Discovery Source": "-",
              "Revenue Category": "-",
              "Total Tagihan Invoice (Rp)": 0,
              "Sudah Dibayar (Rp)": 0,
              "Sisa Piutang (Rp)": 0,
              "Diskon Manual (Rp)": 0,
              "Status Invoice": "-",
            },
          ];

    const ws4 = XLSX.utils.json_to_sheet(sheet4Rows);
    ws4["!cols"] = [
      { wch: 15 }, // Tanggal Daftar
      { wch: 15 }, // Tanggal Mulai
      { wch: 15 }, // Tanggal Selesai
      { wch: 26 }, // Nama Siswa
      { wch: 14 }, // Gender
      { wch: 20 }, // Pekerjaan
      { wch: 14 }, // Cabang
      { wch: 24 }, // Program
      { wch: 14 }, // Durasi
      { wch: 22 }, // Batch
      { wch: 18 }, // Status Enrollment
      { wch: 14 }, // Status Siswa
      { wch: 18 }, // Sumber Lead
      { wch: 20 }, // Discovery Source
      { wch: 20 }, // Revenue Category
      { wch: 24 }, // Total Tagihan
      { wch: 20 }, // Sudah Dibayar
      { wch: 18 }, // Sisa Piutang
      { wch: 18 }, // Diskon Manual
      { wch: 18 }, // Status Invoice
    ];
    XLSX.utils.book_append_sheet(wb, ws4, "Data_Pendaftar");

    const base64Data = XLSX.write(wb, { type: "base64", bookType: "xlsx" });

    // Filename: Laporan_Bisnis_KIS_[Tahun]_[Cabang](_[Bulan]).xlsx
    const branchSlug = (BRANCH_DISPLAY_LABELS[filters.branch] || filters.branch).replace(
      /\s+/g,
      "_"
    );
    const monthSlug =
      filters.startMonth === 1 && filters.endMonth === 12
        ? ""
        : filters.startMonth === filters.endMonth
          ? `_${MONTH_SHORT_LABELS[filters.startMonth - 1]}`
          : `_${MONTH_SHORT_LABELS[filters.startMonth - 1]}-${MONTH_SHORT_LABELS[filters.endMonth - 1]}`;
    const filename = `Laporan_Bisnis_KIS_${filters.year}_${branchSlug}${monthSlug}.xlsx`;

    return { success: true, file: base64Data, filename };
  } catch (error: any) {
    console.error("[exportComprehensiveDashboardData] Error:", error);
    return { error: error?.message || "Gagal membuat file Excel laporan bisnis." };
  }
}

// ── Legacy compatibility aliases (if anything still imports old names) ────────
export async function getDashboardData(timeframe: string = "this_month") {
  const now = new Date();
  const year = timeframe === "last_month" && now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const month =
    timeframe === "last_month"
      ? now.getMonth() === 0
        ? 12
        : now.getMonth()
      : now.getMonth() + 1;

  return getComprehensiveDashboardData({
    year,
    startMonth: timeframe === "this_year" ? 1 : month,
    endMonth: timeframe === "this_year" ? 12 : month,
  });
}

export async function exportRawDashboardData(timeframe: string = "this_month") {
  const now = new Date();
  const year = timeframe === "last_month" && now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const month =
    timeframe === "last_month"
      ? now.getMonth() === 0
        ? 12
        : now.getMonth()
      : now.getMonth() + 1;

  return exportComprehensiveDashboardData({
    year,
    startMonth: timeframe === "this_year" ? 1 : month,
    endMonth: timeframe === "this_year" ? 12 : month,
  });
}
