"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  exportComprehensiveDashboardData,
  getComprehensiveDashboardData,
} from "@/lib/actions/dashboard-actions";
import {
  getDefaultDashboardFilters,
  type DashboardAnalyticsPayload,
  type DashboardFilterOptions,
  type DashboardFilters,
} from "@/lib/dashboard-types";
import DashboardFilterBar from "./components/DashboardFilterBar";
import DashboardKpiSection from "./components/DashboardKpiSection";
import MonthlyTrendsCharts from "./components/MonthlyTrendsCharts";
import EnrollmentAnalyticsSection from "./components/EnrollmentAnalyticsSection";
import ExpenseReportSection from "./components/ExpenseReportSection";

const EMPTY_FILTER_OPTIONS: DashboardFilterOptions = {
  years: [new Date().getFullYear(), new Date().getFullYear() - 1],
  programTypes: [],
  durationOptions: [],
};

export default function DashboardClient() {
  const [filters, setFilters] = useState<DashboardFilters>(() => getDefaultDashboardFilters());
  const [data, setData] = useState<DashboardAnalyticsPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const loadDashboard = useCallback(async (activeFilters: DashboardFilters) => {
    const reqId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const res = await getComprehensiveDashboardData(activeFilters);
      if (reqId !== requestIdRef.current) return;
      if (res.error) {
        setError(res.error);
      } else if (res.data) {
        setData(res.data);
      }
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error("[DashboardClient] load error:", err);
      setError("Terjadi kesalahan saat memuat Dashboard Bisnis.");
    } finally {
      if (reqId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadDashboard(filters);
  }, [filters, loadDashboard]);

  const handleChangeFilters = useCallback((patch: Partial<DashboardFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(getDefaultDashboardFilters());
  }, []);

  const handleDownloadExcel = useCallback(async () => {
    setIsDownloading(true);
    try {
      const res = await exportComprehensiveDashboardData(filters);
      if (!res || res.error || !res.file) {
        alert(res?.error || "Gagal mengekspor laporan Excel.");
        return;
      }

      const byteCharacters = atob(res.file);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename || `Laporan_Bisnis_KIS_${filters.year}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("[DashboardClient] export error:", err);
      alert("Terjadi kesalahan saat membuat file Excel.");
    } finally {
      setIsDownloading(false);
    }
  }, [filters]);

  const appliedFilters = data?.appliedFilters || filters;
  const filterOptions = data?.filterOptions || EMPTY_FILTER_OPTIONS;

  return (
    <div className="flex flex-col gap-6 w-full min-w-0 animate-in fade-in duration-300">
      {/* Sticky / Clean Filter Bar */}
      <DashboardFilterBar
        filters={filters}
        filterOptions={filterOptions}
        isLoading={isLoading}
        isDownloading={isDownloading}
        onChangeFilters={handleChangeFilters}
        onResetFilters={handleResetFilters}
        onDownloadExcel={handleDownloadExcel}
      />

      {/* Error State */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-rose-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <p className="text-sm font-medium">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => loadDashboard(filters)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Coba Lagi
          </button>
        </div>
      )}

      {/* Row 1: KPI Cards + Secondary Financial/Demographic Strip */}
      <DashboardKpiSection
        kpi={data?.kpi}
        appliedFilters={appliedFilters}
        hasEnrollmentScopedFilter={data?.hasEnrollmentScopedFilter ?? false}
        isLoading={isLoading}
      />

      {/* Row 2: Monthly Cashflow & Profit + Enrollment / Leads Trends */}
      <MonthlyTrendsCharts
        monthlySeries={data?.monthlySeries || []}
        compareYoY={appliedFilters.compareYoY}
        year={appliedFilters.year}
        isLoading={isLoading}
      />

      {/* Row 3: Comprehensive Enrollment Analytics (Program x Gender, Gender Donut, Duration, Sources, Occupation) */}
      <EnrollmentAnalyticsSection
        programBreakdown={data?.programBreakdown || []}
        genderBreakdown={data?.genderBreakdown || []}
        durationBreakdown={data?.durationBreakdown || []}
        occupationBreakdown={data?.occupationBreakdown || []}
        leadSourceBreakdown={data?.leadSourceBreakdown || []}
        discoverySourceBreakdown={data?.discoverySourceBreakdown || []}
        revenueCategoryBreakdown={data?.revenueCategoryBreakdown || []}
        totalEnrollments={data?.kpi.totalEnrollments || 0}
        isLoading={isLoading}
      />

      {/* Row 4: Expense Breakdown by Category & Payment Method + Searchable Transactions Table */}
      <ExpenseReportSection
        expenseByCategory={data?.expenseByCategory || []}
        expenseByPaymentMethod={data?.expenseByPaymentMethod || []}
        expenseTransactions={data?.expenseTransactions || []}
        totalExpense={data?.kpi.totalExpense || 0}
        isLoading={isLoading}
      />
    </div>
  );
}
