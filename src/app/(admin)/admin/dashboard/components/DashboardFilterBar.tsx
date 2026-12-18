"use client";

import { useState } from "react";
import {
  Calendar,
  DownloadCloud,
  Filter,
  GitCompareArrows,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  BRANCH_DISPLAY_LABELS,
  LEAD_SOURCE_LABELS,
  MONTH_SHORT_LABELS,
  type BranchFilterOption,
  type DashboardFilterOptions,
  type DashboardFilters,
  type DateBasisOption,
  type GenderFilterOption,
  type LeadSourceFilterOption,
  type StudentStatusFilterOption,
} from "@/lib/dashboard-types";

interface DashboardFilterBarProps {
  filters: DashboardFilters;
  filterOptions: DashboardFilterOptions;
  isLoading: boolean;
  isDownloading: boolean;
  onChangeFilters: (patch: Partial<DashboardFilters>) => void;
  onResetFilters: () => void;
  onDownloadExcel: () => void;
}

const MONTH_PRESETS = [
  { label: "Setahun Penuh", start: 1, end: 12 },
  { label: "Q1", start: 1, end: 3 },
  { label: "Q2", start: 4, end: 6 },
  { label: "Q3", start: 7, end: 9 },
  { label: "Q4", start: 10, end: 12 },
] as const;

export default function DashboardFilterBar({
  filters,
  filterOptions,
  isLoading,
  isDownloading,
  onChangeFilters,
  onResetFilters,
  onDownloadExcel,
}: DashboardFilterBarProps) {
  const [showAdvanced, setShowAdvanced] = useState(true);

  const activeAdvancedCount = [
    filters.programType !== "ALL",
    filters.gender !== "ALL",
    filters.durationOption !== "ALL",
    filters.studentStatus !== "ALL",
    filters.leadSource !== "ALL",
    filters.dateBasis !== "ENROLLMENT",
  ].filter(Boolean).length;

  const hasAnyNonDefaultFilter =
    filters.startMonth !== 1 ||
    filters.endMonth !== 12 ||
    filters.compareYoY ||
    filters.branch !== "ALL" ||
    activeAdvancedCount > 0;

  const availableYears =
    filterOptions.years.length > 0
      ? filterOptions.years
      : [new Date().getFullYear(), new Date().getFullYear() - 1];

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-4 sm:p-5 flex flex-col gap-4">
      {/* Row 1: Period Presets, Year, YoY Toggle, and Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Year Select */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
            <label htmlFor="dash-year" className="text-xs font-semibold text-slate-600">
              Tahun
            </label>
            <select
              id="dash-year"
              value={filters.year}
              onChange={(e) => onChangeFilters({ year: Number(e.target.value) })}
              className="bg-transparent text-sm font-bold text-slate-900 focus:outline-none cursor-pointer pr-1"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {/* Quick Month Range Presets */}
          <div className="flex items-center flex-wrap gap-1 bg-slate-100/80 p-1 rounded-xl">
            {MONTH_PRESETS.map((preset) => {
              const isActive =
                filters.startMonth === preset.start && filters.endMonth === preset.end;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    onChangeFilters({ startMonth: preset.start, endMonth: preset.end })
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    isActive
                      ? "bg-slate-900 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/70"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Custom Month Start - End */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs">
            <select
              aria-label="Bulan Awal"
              value={filters.startMonth}
              onChange={(e) => {
                const start = Number(e.target.value);
                onChangeFilters({
                  startMonth: start,
                  endMonth: start > filters.endMonth ? start : filters.endMonth,
                });
              }}
              className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer"
            >
              {MONTH_SHORT_LABELS.map((label, idx) => (
                <option key={label} value={idx + 1}>
                  {label}
                </option>
              ))}
            </select>
            <span className="text-slate-400 font-medium">–</span>
            <select
              aria-label="Bulan Akhir"
              value={filters.endMonth}
              onChange={(e) => {
                const end = Number(e.target.value);
                onChangeFilters({
                  endMonth: end,
                  startMonth: end < filters.startMonth ? end : filters.startMonth,
                });
              }}
              className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer"
            >
              {MONTH_SHORT_LABELS.map((label, idx) => (
                <option key={label} value={idx + 1}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* YoY Comparison Toggle */}
          <button
            type="button"
            onClick={() => onChangeFilters({ compareYoY: !filters.compareYoY })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all whitespace-nowrap ${
              filters.compareYoY
                ? "bg-indigo-50 border-indigo-300 text-indigo-700 shadow-xs"
                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <GitCompareArrows className="w-3.5 h-3.5" />
            <span>Bandingkan YoY ({filters.year - 1})</span>
            <span
              className={`ml-0.5 inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                filters.compareYoY ? "bg-indigo-600 justify-end" : "bg-slate-300 justify-start"
              }`}
            >
              <span className="h-3 w-3 rounded-full bg-white shadow-xs" />
            </span>
          </button>
        </div>

        {/* Right Actions: Toggle Filters, Reset, Excel Download */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
            <span>Filter Detail</span>
            {activeAdvancedCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-indigo-100 text-indigo-700">
                {activeAdvancedCount}
              </span>
            )}
            {showAdvanced ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {hasAnyNonDefaultFilter && (
            <button
              type="button"
              onClick={onResetFilters}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={onDownloadExcel}
            disabled={isDownloading || isLoading}
            className={`px-4 py-2 rounded-xl font-semibold text-white shadow-sm transition-all flex items-center justify-center gap-2 text-xs sm:text-sm whitespace-nowrap ${
              isDownloading || isLoading
                ? "bg-slate-400 cursor-not-allowed"
                : "bg-emerald-600 hover:bg-emerald-700 hover:shadow-md cursor-pointer"
            }`}
          >
            {isDownloading ? (
              <svg
                className="animate-spin h-4 w-4 text-white"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
            ) : (
              <DownloadCloud className="w-4 h-4" />
            )}
            <span>{isDownloading ? "Menyiapkan Excel..." : "Download Excel (.xlsx)"}</span>
          </button>
        </div>
      </div>

      {/* Row 2: Branch Pills + Detailed Segment Filters */}
      {showAdvanced && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {/* Cabang */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Filter className="w-3 h-3" /> Cabang
            </label>
            <select
              value={filters.branch}
              onChange={(e) =>
                onChangeFilters({ branch: e.target.value as BranchFilterOption })
              }
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs font-medium rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            >
              {(["ALL", "KARTASURA", "CABANG_2", "CABANG_3"] as BranchFilterOption[]).map((b) => (
                <option key={b} value={b}>
                  {BRANCH_DISPLAY_LABELS[b] || b}
                </option>
              ))}
            </select>
          </div>

          {/* Program */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Program
            </label>
            <select
              value={filters.programType}
              onChange={(e) => onChangeFilters({ programType: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs font-medium rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            >
              <option value="ALL">Semua Program</option>
              {filterOptions.programTypes.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {/* Gender */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Gender
            </label>
            <select
              value={filters.gender}
              onChange={(e) =>
                onChangeFilters({ gender: e.target.value as GenderFilterOption })
              }
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs font-medium rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            >
              <option value="ALL">Semua Gender</option>
              <option value="Laki-laki">Laki-laki</option>
              <option value="Perempuan">Perempuan</option>
              <option value="Belum Diisi">Belum Diisi</option>
            </select>
          </div>

          {/* Durasi */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Durasi Program
            </label>
            <select
              value={filters.durationOption}
              onChange={(e) => onChangeFilters({ durationOption: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs font-medium rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            >
              <option value="ALL">Semua Durasi</option>
              {filterOptions.durationOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Status Siswa */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Status Siswa
            </label>
            <select
              value={filters.studentStatus}
              onChange={(e) =>
                onChangeFilters({
                  studentStatus: e.target.value as StudentStatusFilterOption,
                })
              }
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs font-medium rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            >
              <option value="ALL">Semua (Baru &amp; Repeat)</option>
              <option value="NEW">Siswa Baru</option>
              <option value="REPEAT">Repeat Order</option>
            </select>
          </div>

          {/* Sumber Lead */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Sumber Lead
            </label>
            <select
              value={filters.leadSource}
              onChange={(e) =>
                onChangeFilters({
                  leadSource: e.target.value as LeadSourceFilterOption,
                })
              }
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs font-medium rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            >
              {(["ALL", "META_ADS", "WEBSITE", "ORGANIC"] as LeadSourceFilterOption[]).map(
                (src) => (
                  <option key={src} value={src}>
                    {LEAD_SOURCE_LABELS[src] || src}
                  </option>
                )
              )}
            </select>
          </div>

          {/* Basis Tanggal Pendaftar */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Basis Bulan Pendaftar
            </label>
            <select
              value={filters.dateBasis}
              onChange={(e) =>
                onChangeFilters({ dateBasis: e.target.value as DateBasisOption })
              }
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 text-xs font-medium rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            >
              <option value="ENROLLMENT">Tanggal Daftar</option>
              <option value="START_DATE">Tanggal Mulai Kelas</option>
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
