"use client";

import { useState } from "react";
import { Briefcase, Clock, Compass, GraduationCap, Users } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCompactIDR,
  formatCurrencyIDR,
  formatPercent,
  type BreakdownItem,
  type ProgramBreakdownRow,
} from "@/lib/dashboard-types";
import ChartFrame from "./ChartFrame";

interface EnrollmentAnalyticsSectionProps {
  programBreakdown: ProgramBreakdownRow[];
  genderBreakdown: BreakdownItem[];
  durationBreakdown: BreakdownItem[];
  occupationBreakdown: BreakdownItem[];
  leadSourceBreakdown: BreakdownItem[];
  discoverySourceBreakdown: BreakdownItem[];
  revenueCategoryBreakdown: BreakdownItem[];
  totalEnrollments: number;
  isLoading: boolean;
}

const GENDER_COLORS: Record<string, string> = {
  "Laki-laki": "#3b82f6",
  Perempuan: "#ec4899",
  "Belum Diisi": "#94a3b8",
};

const PROGRESS_BAR_COLORS = [
  "bg-indigo-500",
  "bg-emerald-500",
  "bg-sky-500",
  "bg-amber-500",
  "bg-violet-500",
  "bg-rose-500",
  "bg-teal-500",
  "bg-slate-400",
];

export default function EnrollmentAnalyticsSection({
  programBreakdown,
  genderBreakdown,
  durationBreakdown,
  occupationBreakdown,
  leadSourceBreakdown,
  discoverySourceBreakdown,
  revenueCategoryBreakdown,
  totalEnrollments,
  isLoading,
}: EnrollmentAnalyticsSectionProps) {
  const [sourceTab, setSourceTab] = useState<"source" | "discovery" | "revenueCategory">(
    "source"
  );

  const activeGenderPieData = genderBreakdown.filter((g) => g.count > 0);
  const topDurationData = durationBreakdown.slice(0, 8);

  const activeSourceList =
    sourceTab === "source"
      ? leadSourceBreakdown
      : sourceTab === "discovery"
        ? discoverySourceBreakdown
        : revenueCategoryBreakdown;

  return (
    <div className="flex flex-col gap-5">
      {/* Row 3A: Program x Gender Stacked Bar + Table (8 cols) & Gender Donut (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Program x Gender Distribution */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col gap-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                <GraduationCap className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Laporan Pendaftar per Program &amp; Gender
                </h2>
                <p className="text-xs text-slate-500">
                  Komposisi Laki-laki vs Perempuan dan omzet per program
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
              {totalEnrollments.toLocaleString("id-ID")} Total Pendaftar
            </span>
          </div>

          {isLoading ? (
            <div className="w-full h-[280px] bg-slate-50 animate-pulse rounded-xl" />
          ) : programBreakdown.length > 0 ? (
            <>
              <ChartFrame height={270}>
                <BarChart
                  data={programBreakdown.slice(0, 10)}
                  margin={{ top: 8, right: 12, left: -12, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="programType"
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={54}
                    tick={{ fill: "#475569", fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                    tick={{ fill: "#64748B", fontSize: 12 }}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #E2E8F0",
                      boxShadow: "0 10px 15px -3px rgb(0 0 0 / 0.08)",
                      fontSize: "12px",
                    }}
                    labelStyle={{ fontWeight: 700, color: "#0F172A", marginBottom: "6px" }}
                    formatter={(value, name) => [
                      `${Number(value ?? 0).toLocaleString("id-ID")} siswa`,
                      String(name ?? ""),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar
                    dataKey="male"
                    name="Laki-laki"
                    stackId="gender"
                    fill="#3b82f6"
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="female"
                    name="Perempuan"
                    stackId="gender"
                    fill="#ec4899"
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="unknownGender"
                    name="Belum Diisi"
                    stackId="gender"
                    fill="#94a3b8"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ChartFrame>

              {/* Compact Summary Table */}
              <div className="w-full overflow-x-auto border border-slate-100 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200">
                      <th className="py-2.5 px-3 font-semibold">Program</th>
                      <th className="py-2.5 px-2.5 text-right font-semibold text-blue-600">L</th>
                      <th className="py-2.5 px-2.5 text-right font-semibold text-pink-600">P</th>
                      <th className="py-2.5 px-2.5 text-right font-semibold">N/A</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Total</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Porsi</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Omzet Terbayar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {programBreakdown.map((row) => (
                      <tr key={row.programType} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                          {row.programType}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-medium text-blue-700">
                          {row.male}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-medium text-pink-700">
                          {row.female}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-slate-400">
                          {row.unknownGender}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                          {row.total}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-600">
                          {formatPercent(row.sharePercent)}
                        </td>
                        <td
                          className="py-2.5 px-3 text-right font-semibold text-emerald-700 whitespace-nowrap"
                          title={formatCurrencyIDR(row.revenue)}
                        >
                          {formatCompactIDR(row.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="w-full h-[260px] bg-slate-50 border border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center text-slate-400 text-sm">
              <GraduationCap className="w-7 h-7 mb-2 opacity-30" />
              <p>Belum ada data pendaftar program pada filter ini.</p>
            </div>
          )}
        </div>

        {/* Gender Donut Chart */}
        <div className="xl:col-span-4 min-w-0 bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="p-2 rounded-xl bg-pink-50 text-pink-600">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Proporsi Gender Siswa</h2>
              <p className="text-xs text-slate-500">Distribusi pendaftar berdasarkan jenis kelamin</p>
            </div>
          </div>

          {isLoading ? (
            <div className="w-full h-[240px] bg-slate-50 animate-pulse rounded-xl" />
          ) : activeGenderPieData.length > 0 ? (
            <div className="flex flex-col items-center gap-4 flex-1 justify-center">
              <div className="w-full min-w-0 relative" style={{ height: 220 }}>
                <ChartFrame height={220}>
                  <PieChart>
                    <Pie
                      data={activeGenderPieData}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={88}
                      paddingAngle={3}
                    >
                      {activeGenderPieData.map((entry) => (
                        <Cell
                          key={entry.label}
                          fill={GENDER_COLORS[entry.label] || "#64748b"}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #E2E8F0",
                        fontSize: "12px",
                      }}
                      formatter={(value, name) => [
                        `${Number(value ?? 0).toLocaleString("id-ID")} siswa`,
                        String(name ?? ""),
                      ]}
                    />
                  </PieChart>
                </ChartFrame>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-black text-slate-900">
                    {totalEnrollments.toLocaleString("id-ID")}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">Siswa</span>
                </div>
              </div>

              <div className="w-full flex flex-col gap-2">
                {genderBreakdown.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: GENDER_COLORS[item.label] || "#64748b" }}
                      />
                      <span className="font-semibold text-slate-700">{item.label}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {item.count.toLocaleString("id-ID")}
                      </span>
                      <span className="text-slate-500 w-12 text-right">
                        ({formatPercent(item.sharePercent)})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="w-full h-[240px] bg-slate-50 border border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center text-slate-400 text-sm">
              <Users className="w-7 h-7 mb-2 opacity-30" />
              <p>Belum ada data gender siswa.</p>
            </div>
          )}
        </div>
      </div>

      {/* Row 3B: 3 Compact Analytical Cards (Duration, Lead Source/Rev Category, Occupation) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 1. Durasi Program (Horizontal BarChart) */}
        <div className="min-w-0 bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col gap-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="p-2 rounded-xl bg-sky-50 text-sky-600">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Durasi Program</h3>
              <p className="text-xs text-slate-500">Preferensi lama belajar pendaftar</p>
            </div>
          </div>

          {isLoading ? (
            <div className="w-full h-[220px] bg-slate-50 animate-pulse rounded-xl" />
          ) : topDurationData.length > 0 ? (
            <ChartFrame height={230}>
              <BarChart
                data={topDurationData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 11 }}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={84}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#334155", fontSize: 11, fontWeight: 600 }}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "10px",
                    border: "1px solid #E2E8F0",
                    fontSize: "12px",
                  }}
                  formatter={(value) => [
                    `${Number(value ?? 0).toLocaleString("id-ID")} pendaftar`,
                    "Jumlah",
                  ]}
                />
                <Bar dataKey="count" fill="#0ea5e9" radius={[0, 6, 6, 0]} maxBarSize={20} />
              </BarChart>
            </ChartFrame>
          ) : (
            <div className="h-[220px] bg-slate-50 border border-dashed border-slate-200 rounded-xl flex items-center justify-center text-xs text-slate-400">
              Belum ada data durasi program.
            </div>
          )}
        </div>

        {/* 2. Sumber Lead, Discovery Source & Revenue Category */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                <Compass className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Sumber Lead &amp; Omzet</h3>
                <p className="text-xs text-slate-500">Kanal akuisisi &amp; kategori CRM</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setSourceTab("source")}
              className={`flex-1 py-1.5 px-2 rounded-lg transition-all ${
                sourceTab === "source"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Sumber Lead
            </button>
            <button
              type="button"
              onClick={() => setSourceTab("discovery")}
              className={`flex-1 py-1.5 px-2 rounded-lg transition-all ${
                sourceTab === "discovery"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Kanal Info
            </button>
            <button
              type="button"
              onClick={() => setSourceTab("revenueCategory")}
              className={`flex-1 py-1.5 px-2 rounded-lg transition-all ${
                sourceTab === "revenueCategory"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Kat. Omzet
            </button>
          </div>

          {isLoading ? (
            <div className="w-full h-[180px] bg-slate-50 animate-pulse rounded-xl" />
          ) : activeSourceList.length > 0 ? (
            <div className="flex flex-col gap-3 max-h-[200px] overflow-y-auto pr-1">
              {activeSourceList.map((item, idx) => (
                <div key={item.label} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-700 truncate">{item.label}</span>
                    <span className="text-slate-600 font-medium whitespace-nowrap">
                      <strong className="text-slate-900">
                        {item.count.toLocaleString("id-ID")}
                      </strong>{" "}
                      ({formatPercent(item.sharePercent)})
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        PROGRESS_BAR_COLORS[idx % PROGRESS_BAR_COLORS.length]
                      }`}
                      style={{ width: `${Math.min(100, Math.max(2, item.sharePercent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="h-[180px] bg-slate-50 border border-dashed border-slate-200 rounded-xl flex items-center justify-center text-xs text-slate-400">
              Belum ada data leads pada periode ini.
            </div>
          )}
        </div>

        {/* 3. Profil Pekerjaan (User.occupation) */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col gap-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="p-2 rounded-xl bg-violet-50 text-violet-600">
              <Briefcase className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Profil Pekerjaan Siswa</h3>
              <p className="text-xs text-slate-500">Segmen pelajar, mahasiswa, pekerja, dll.</p>
            </div>
          </div>

          {isLoading ? (
            <div className="w-full h-[220px] bg-slate-50 animate-pulse rounded-xl" />
          ) : occupationBreakdown.length > 0 ? (
            <div className="flex flex-col gap-3 max-h-[230px] overflow-y-auto pr-1">
              {occupationBreakdown.slice(0, 8).map((item, idx) => (
                <div key={item.label} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-700 truncate">{item.label}</span>
                    <span className="text-slate-600 font-medium whitespace-nowrap">
                      <strong className="text-slate-900">
                        {item.count.toLocaleString("id-ID")}
                      </strong>{" "}
                      ({formatPercent(item.sharePercent)})
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        PROGRESS_BAR_COLORS[(idx + 2) % PROGRESS_BAR_COLORS.length]
                      }`}
                      style={{ width: `${Math.min(100, Math.max(2, item.sharePercent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="h-[220px] bg-slate-50 border border-dashed border-slate-200 rounded-xl flex items-center justify-center text-xs text-slate-400">
              Belum ada data pekerjaan siswa.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
