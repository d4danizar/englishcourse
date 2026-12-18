/**
 * Pure client-safe types, labels, and formatting helpers for the Business Dashboard.
 * Keep 100% free of Prisma / Node built-ins for Turbopack RSC safety.
 */

export type BranchFilterOption = "ALL" | "KARTASURA" | "CABANG_2" | "CABANG_3";
export type GenderFilterOption = "ALL" | "Laki-laki" | "Perempuan" | "Belum Diisi";
export type StudentStatusFilterOption = "ALL" | "NEW" | "REPEAT";
export type LeadSourceFilterOption = "ALL" | "META_ADS" | "WEBSITE" | "ORGANIC";
export type DateBasisOption = "ENROLLMENT" | "START_DATE";

export interface DashboardFilters {
  year: number;
  startMonth: number; // 1 - 12
  endMonth: number;   // 1 - 12
  compareYoY: boolean;
  branch: BranchFilterOption;
  programType: string; // "ALL" or normalized program name
  gender: GenderFilterOption;
  durationOption: string; // "ALL" or normalized duration label
  studentStatus: StudentStatusFilterOption;
  leadSource: LeadSourceFilterOption;
  dateBasis: DateBasisOption;
}

export interface KpiSummary {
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
  // YoY comparison deltas (% change vs previous year; null if compareYoY=false or prev=0)
  yoy?: {
    prevYear: number;
    prevLeads: number;
    prevClosing: number;
    prevEnrollments: number;
    prevGrossRevenue: number;
    prevTotalExpense: number;
    prevNetProfit: number;
    leadsDeltaPct: number | null;
    closingDeltaPct: number | null;
    enrollmentsDeltaPct: number | null;
    grossRevenueDeltaPct: number | null;
    totalExpenseDeltaPct: number | null;
    netProfitDeltaPct: number | null;
  };
}

export interface MonthlyPoint {
  month: number; // 1 - 12
  label: string; // "Jan", "Feb", ...
  fullLabel: string; // "Januari", ...
  leads: number;
  closing: number;
  closingRate: number;
  enrollments: number;
  newStudents: number;
  repeatStudents: number;
  grossRevenue: number;
  totalExpense: number;
  netProfit: number;
  profitMargin: number;
  // YoY previous year metrics
  prevGrossRevenue?: number;
  prevTotalExpense?: number;
  prevNetProfit?: number;
  prevEnrollments?: number;
  prevLeads?: number;
  prevClosing?: number;
}

export interface ProgramBreakdownRow {
  programType: string;
  total: number;
  male: number;
  female: number;
  unknownGender: number;
  newStudents: number;
  repeatStudents: number;
  revenue: number;
  invoiceTotal: number;
  manualDiscount: number;
  sharePercent: number;
}

export interface BreakdownItem {
  label: string;
  count: number;
  amount?: number;
  sharePercent: number;
}

export interface ExpenseCategoryRow {
  category: string;
  label: string;
  amount: number;
  count: number;
  sharePercent: number;
}

export interface ExpenseTransactionRow {
  id: string;
  date: string; // ISO string
  category: string;
  categoryLabel: string;
  branch: string;
  branchLabel: string;
  paymentMethod: string;
  description: string;
  amount: number;
  recordedByName: string;
}

export interface DashboardFilterOptions {
  years: number[];
  programTypes: string[];
  durationOptions: string[];
}

export interface DashboardAnalyticsPayload {
  appliedFilters: DashboardFilters;
  hasEnrollmentScopedFilter: boolean;
  kpi: KpiSummary;
  monthlySeries: MonthlyPoint[];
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
  filterOptions: DashboardFilterOptions;
}

export const BRANCH_DISPLAY_LABELS: Record<string, string> = {
  ALL: "Semua Cabang",
  KARTASURA: "Kartasura",
  CABANG_2: "Serengan",
  CABANG_3: "Cabang 3",
};

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  SALARY: "Gaji & Payroll",
  OPERATIONAL: "Operasional",
  MARKETING: "Marketing & Iklan",
  REGISTRATION_FEE: "Biaya Pendaftaran",
  DP: "DP",
  PELUNASAN: "Pelunasan",
  OTHER: "Lain-lain",
};

export const LEAD_SOURCE_LABELS: Record<string, string> = {
  ALL: "Semua Sumber",
  META_ADS: "Meta Ads",
  WEBSITE: "Website",
  ORGANIC: "Organik / WA Langsung",
};

export const MONTH_SHORT_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

export const MONTH_FULL_LABELS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

export function formatCurrencyIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatCompactIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(2).replace(".", ",")} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace(".", ",")} Jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${(abs / 1_000).toFixed(0)} rb`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString("id-ID")}`;
}

export function formatPercent(val: number, decimals: number = 1): string {
  const safe = Number.isFinite(val) ? val : 0;
  return `${safe.toFixed(decimals).replace(".", ",")}%`;
}

export function calcSafeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) return null;
  const delta = ((current - previous) / Math.abs(previous)) * 100;
  return Number.isFinite(delta) ? Math.round(delta * 10) / 10 : null;
}

export function getDefaultDashboardFilters(): DashboardFilters {
  return {
    year: new Date().getFullYear(),
    startMonth: 1,
    endMonth: 12,
    compareYoY: false,
    branch: "ALL",
    programType: "ALL",
    gender: "ALL",
    durationOption: "ALL",
    studentStatus: "ALL",
    leadSource: "ALL",
    dateBasis: "ENROLLMENT",
  };
}
