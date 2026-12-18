"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  BadgePercent,
  Info,
  Receipt,
  Repeat,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import {
  BRANCH_DISPLAY_LABELS,
  MONTH_SHORT_LABELS,
  formatCompactIDR,
  formatCurrencyIDR,
  formatPercent,
  type DashboardFilters,
  type KpiSummary,
} from "@/lib/dashboard-types";

interface DashboardKpiSectionProps {
  kpi?: KpiSummary;
  appliedFilters: DashboardFilters;
  hasEnrollmentScopedFilter: boolean;
  isLoading: boolean;
}

function YoYBadge({
  delta,
  prevYear,
  invertGood = false,
}: {
  delta: number | null | undefined;
  prevYear: number;
  invertGood?: boolean;
}) {
  if (delta === null || delta === undefined) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
        vs {prevYear}: N/A
      </span>
    );
  }
  const isUp = delta >= 0;
  const isGood = invertGood ? !isUp : isUp;
  const colorClass = isGood
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : "bg-rose-50 text-rose-700 border-rose-200";

  return (
    <span
      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${colorClass}`}
      title={`Perbandingan terhadap periode sama tahun ${prevYear}`}
    >
      {isUp ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {isUp ? "+" : ""}
      {delta.toFixed(1).replace(".", ",")}% vs {prevYear}
    </span>
  );
}

export default function DashboardKpiSection({
  kpi,
  appliedFilters,
  hasEnrollmentScopedFilter,
  isLoading,
}: DashboardKpiSectionProps) {
  const periodLabel =
    appliedFilters.startMonth === 1 && appliedFilters.endMonth === 12
      ? `Jan – Des ${appliedFilters.year}`
      : appliedFilters.startMonth === appliedFilters.endMonth
        ? `${MONTH_SHORT_LABELS[appliedFilters.startMonth - 1]} ${appliedFilters.year}`
        : `${MONTH_SHORT_LABELS[appliedFilters.startMonth - 1]} – ${MONTH_SHORT_LABELS[appliedFilters.endMonth - 1]} ${appliedFilters.year}`;

  const branchLabel = BRANCH_DISPLAY_LABELS[appliedFilters.branch] || appliedFilters.branch;

  const totalEnrollments = kpi?.totalEnrollments || 0;
  const repeatShare =
    totalEnrollments > 0 ? ((kpi?.repeatStudents || 0) / totalEnrollments) * 100 : 0;
  const knownGenderTotal = (kpi?.maleCount || 0) + (kpi?.femaleCount || 0);
  const malePct = knownGenderTotal > 0 ? ((kpi?.maleCount || 0) / knownGenderTotal) * 100 : 0;
  const femalePct = knownGenderTotal > 0 ? ((kpi?.femaleCount || 0) / knownGenderTotal) * 100 : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Subtle Note when enrollment-specific filters are active */}
      {hasEnrollmentScopedFilter && (
        <div className="flex items-start gap-2.5 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-800 text-xs">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <p>
            <strong>Catatan Cakupan Filter:</strong> Filter Program, Gender, Durasi, Status Siswa,
            atau Sumber Lead diterapkan pada seluruh metrik <strong>Pendaftar, Demografi &amp; Invoice</strong>.
            Data <strong>Cashflow (Pendapatan Kotor &amp; Pengeluaran)</strong> tetap mencerminkan
            agregat <strong>{branchLabel}</strong> pada periode <strong>{periodLabel}</strong> karena
            transaksi kas pengeluaran tidak terikat ke profil individu siswa.
          </p>
        </div>
      )}

      {/* Primary Row: 4 Main Financial & Growth KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Pendapatan Kotor */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Pendapatan Kotor (Cash-In)
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {branchLabel} • {periodLabel}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div>
            {isLoading ? (
              <div className="h-8 w-36 bg-slate-200 animate-pulse rounded-lg" />
            ) : (
              <>
                <p
                  className="text-2xl font-black text-slate-900 tracking-tight truncate"
                  title={formatCurrencyIDR(kpi?.grossRevenue || 0)}
                >
                  {formatCompactIDR(kpi?.grossRevenue || 0)}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">
                  {formatCurrencyIDR(kpi?.grossRevenue || 0)}
                </p>
              </>
            )}
          </div>
          {kpi?.yoy && !isLoading && (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <YoYBadge delta={kpi.yoy.grossRevenueDeltaPct} prevYear={kpi.yoy.prevYear} />
              <span className="text-[11px] text-slate-400 truncate">
                {formatCompactIDR(kpi.yoy.prevGrossRevenue)}
              </span>
            </div>
          )}
        </div>

        {/* 2. Total Pengeluaran */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Pengeluaran
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Cashflow Expense • {branchLabel}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 shrink-0">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>
          <div>
            {isLoading ? (
              <div className="h-8 w-36 bg-slate-200 animate-pulse rounded-lg" />
            ) : (
              <>
                <p
                  className="text-2xl font-black text-slate-900 tracking-tight truncate"
                  title={formatCurrencyIDR(kpi?.totalExpense || 0)}
                >
                  {formatCompactIDR(kpi?.totalExpense || 0)}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">
                  {formatCurrencyIDR(kpi?.totalExpense || 0)}
                </p>
              </>
            )}
          </div>
          {kpi?.yoy && !isLoading && (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <YoYBadge
                delta={kpi.yoy.totalExpenseDeltaPct}
                prevYear={kpi.yoy.prevYear}
                invertGood
              />
              <span className="text-[11px] text-slate-400 truncate">
                {formatCompactIDR(kpi.yoy.prevTotalExpense)}
              </span>
            </div>
          )}
        </div>

        {/* 3. Pendapatan Bersih (Net Profit) + Margin */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Pendapatan Bersih (Net Profit)
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    (kpi?.profitMargin || 0) >= 0
                      ? "bg-indigo-50 text-indigo-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  Margin {formatPercent(kpi?.profitMargin || 0)}
                </span>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <div>
            {isLoading ? (
              <div className="h-8 w-36 bg-slate-200 animate-pulse rounded-lg" />
            ) : (
              <>
                <p
                  className={`text-2xl font-black tracking-tight truncate ${
                    (kpi?.netProfit || 0) < 0 ? "text-rose-600" : "text-slate-900"
                  }`}
                  title={formatCurrencyIDR(kpi?.netProfit || 0)}
                >
                  {formatCompactIDR(kpi?.netProfit || 0)}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">
                  {formatCurrencyIDR(kpi?.netProfit || 0)}
                </p>
              </>
            )}
          </div>
          {kpi?.yoy && !isLoading && (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <YoYBadge delta={kpi.yoy.netProfitDeltaPct} prevYear={kpi.yoy.prevYear} />
              <span className="text-[11px] text-slate-400 truncate">
                {formatCompactIDR(kpi.yoy.prevNetProfit)}
              </span>
            </div>
          )}
        </div>

        {/* 4. Leads, Closing Rate & Total Pendaftar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Leads &amp; Closing Rate
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-50 text-sky-700">
                  Closing {formatPercent(kpi?.closingRate || 0)}
                </span>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-sky-50 text-sky-600 shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div>
            {isLoading ? (
              <div className="h-8 w-36 bg-slate-200 animate-pulse rounded-lg" />
            ) : (
              <>
                <div className="flex items-baseline gap-2">
                  <p className="text-2xl font-black text-slate-900 tracking-tight">
                    {(kpi?.totalEnrollments || 0).toLocaleString("id-ID")}
                  </p>
                  <span className="text-xs font-semibold text-slate-500">Pendaftar</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">
                  <strong className="text-slate-700">
                    {(kpi?.totalLeads || 0).toLocaleString("id-ID")}
                  </strong>{" "}
                  Leads •{" "}
                  <strong className="text-emerald-700">
                    {(kpi?.totalClosing || 0).toLocaleString("id-ID")}
                  </strong>{" "}
                  Closing
                </p>
              </>
            )}
          </div>
          {kpi?.yoy && !isLoading && (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <YoYBadge delta={kpi.yoy.enrollmentsDeltaPct} prevYear={kpi.yoy.prevYear} />
              <span className="text-[11px] text-slate-400">
                {kpi.yoy.prevEnrollments.toLocaleString("id-ID")} siswa
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Secondary Compact Strip: A/R, Diskon Manual, Baru vs Repeat, Rasio Gender */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Piutang Belum Lunas (A/R)
            </p>
            {isLoading ? (
              <div className="h-5 w-28 bg-slate-200 animate-pulse rounded mt-1" />
            ) : (
              <p
                className="text-base font-bold text-amber-700 truncate mt-0.5"
                title={formatCurrencyIDR(kpi?.totalOutstandingAR || 0)}
              >
                {formatCurrencyIDR(kpi?.totalOutstandingAR || 0)}
              </p>
            )}
          </div>
          <Receipt className="w-5 h-5 text-amber-500 shrink-0" />
        </div>

        <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Total Diskon Manual
            </p>
            {isLoading ? (
              <div className="h-5 w-28 bg-slate-200 animate-pulse rounded mt-1" />
            ) : (
              <p
                className="text-base font-bold text-slate-800 truncate mt-0.5"
                title={formatCurrencyIDR(kpi?.totalManualDiscount || 0)}
              >
                {formatCurrencyIDR(kpi?.totalManualDiscount || 0)}
              </p>
            )}
          </div>
          <BadgePercent className="w-5 h-5 text-violet-500 shrink-0" />
        </div>

        <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Siswa Baru vs Repeat
            </p>
            {isLoading ? (
              <div className="h-5 w-32 bg-slate-200 animate-pulse rounded mt-1" />
            ) : (
              <p className="text-sm font-bold text-slate-800 mt-0.5">
                <span className="text-blue-600">{kpi?.newStudents || 0} Baru</span>
                <span className="text-slate-400 mx-1.5">/</span>
                <span className="text-violet-600">{kpi?.repeatStudents || 0} Repeat</span>
                <span className="text-[11px] font-medium text-slate-500 ml-1.5">
                  ({formatPercent(repeatShare, 0)})
                </span>
              </p>
            )}
          </div>
          <Repeat className="w-5 h-5 text-blue-500 shrink-0" />
        </div>

        <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Rasio Gender (L / P)
            </p>
            {isLoading ? (
              <div className="h-5 w-32 bg-slate-200 animate-pulse rounded mt-1" />
            ) : (
              <p className="text-sm font-bold text-slate-800 mt-0.5">
                <span className="text-sky-600">
                  L: {kpi?.maleCount || 0} ({formatPercent(malePct, 0)})
                </span>
                <span className="text-slate-400 mx-1.5">•</span>
                <span className="text-pink-600">
                  P: {kpi?.femaleCount || 0} ({formatPercent(femalePct, 0)})
                </span>
              </p>
            )}
          </div>
          <Users className="w-5 h-5 text-pink-500 shrink-0" />
        </div>
      </div>
    </div>
  );
}
