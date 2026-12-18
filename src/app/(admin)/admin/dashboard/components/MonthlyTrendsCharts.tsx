"use client";

import { useState } from "react";
import { Activity, BarChart3 } from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCurrencyIDR,
  type MonthlyPoint,
} from "@/lib/dashboard-types";
import ChartFrame from "./ChartFrame";

interface MonthlyTrendsChartsProps {
  monthlySeries: MonthlyPoint[];
  compareYoY: boolean;
  year: number;
  isLoading: boolean;
}

export default function MonthlyTrendsCharts({
  monthlySeries,
  compareYoY,
  year,
  isLoading,
}: MonthlyTrendsChartsProps) {
  const [rightTab, setRightTab] = useState<"enrollments" | "pipeline">("enrollments");

  const hasCashflowData = monthlySeries.some(
    (m) =>
      m.grossRevenue > 0 ||
      m.totalExpense > 0 ||
      (compareYoY && ((m.prevGrossRevenue || 0) > 0 || (m.prevNetProfit || 0) !== 0))
  );

  const hasEnrollmentOrLeadData = monthlySeries.some(
    (m) =>
      m.enrollments > 0 ||
      m.leads > 0 ||
      m.closing > 0 ||
      (compareYoY && (m.prevEnrollments || 0) > 0)
  );

  const yAxisCurrencyFormatter = (val: number) => {
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : "";
    if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}M`;
    if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(0)}Jt`;
    if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(0)}rb`;
    return `${sign}${abs}`;
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left: Cashflow & Net Profit ComposedChart (7 cols) */}
      <div className="xl:col-span-7 min-w-0 bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Arus Kas &amp; Profit Bulanan ({year})
              </h2>
              <p className="text-xs text-slate-500">
                Pendapatan kotor, pengeluaran, dan laba bersih per bulan
              </p>
            </div>
          </div>
          {compareYoY && (
            <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-semibold">
              Garis putus: Profit {year - 1}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="w-full h-[320px] bg-slate-50 animate-pulse rounded-xl flex items-center justify-center">
            <span className="text-sm text-slate-400 font-medium">Memuat grafik arus kas...</span>
          </div>
        ) : hasCashflowData ? (
          <ChartFrame height={320}>
            <ComposedChart
              data={monthlySeries}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#64748B", fontSize: 12 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#64748B", fontSize: 12 }}
                tickFormatter={yAxisCurrencyFormatter}
                width={56}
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
                  formatCurrencyIDR(Number(value ?? 0)),
                  String(name ?? ""),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
              <Bar
                dataKey="grossRevenue"
                name="Pendapatan Kotor"
                fill="#10b981"
                radius={[5, 5, 0, 0]}
                maxBarSize={24}
              />
              <Bar
                dataKey="totalExpense"
                name="Pengeluaran"
                fill="#f43f5e"
                radius={[5, 5, 0, 0]}
                maxBarSize={24}
              />
              <Line
                type="monotone"
                dataKey="netProfit"
                name="Pendapatan Bersih"
                stroke="#4f46e5"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: "#4f46e5" }}
                activeDot={{ r: 6 }}
              />
              {compareYoY && (
                <Line
                  type="monotone"
                  dataKey="prevNetProfit"
                  name={`Profit ${year - 1}`}
                  stroke="#f59e0b"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  dot={false}
                />
              )}
            </ComposedChart>
          </ChartFrame>
        ) : (
          <div className="w-full h-[320px] bg-slate-50 border border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center text-slate-400 text-sm">
            <Activity className="w-7 h-7 mb-2 opacity-30" />
            <p>Belum ada data arus kas pada periode ini.</p>
          </div>
        )}
      </div>

      {/* Right: Monthly Enrollment & Lead Pipeline ComposedChart (5 cols) */}
      <div className="xl:col-span-5 min-w-0 bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {rightTab === "enrollments" ? "Tren Pendaftar Bulanan" : "Leads vs Closing"}
              </h2>
              <p className="text-xs text-slate-500">
                {rightTab === "enrollments"
                  ? "Siswa Baru vs Repeat Order per bulan"
                  : "Volume leads masuk dibanding closing"}
              </p>
            </div>
          </div>

          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setRightTab("enrollments")}
              className={`px-2.5 py-1 rounded-md transition-all ${
                rightTab === "enrollments"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Pendaftar
            </button>
            <button
              type="button"
              onClick={() => setRightTab("pipeline")}
              className={`px-2.5 py-1 rounded-md transition-all ${
                rightTab === "pipeline"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Leads/Closing
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="w-full h-[320px] bg-slate-50 animate-pulse rounded-xl flex items-center justify-center">
            <span className="text-sm text-slate-400 font-medium">Memuat grafik pendaftar...</span>
          </div>
        ) : hasEnrollmentOrLeadData ? (
          rightTab === "enrollments" ? (
            <ChartFrame key="enrollments-chart" height={320}>
              <ComposedChart
                data={monthlySeries}
                margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 12 }}
                  allowDecimals={false}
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
                <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                <Bar
                  dataKey="newStudents"
                  name="Siswa Baru"
                  stackId="enr"
                  fill="#3b82f6"
                  radius={[0, 0, 0, 0]}
                  maxBarSize={26}
                />
                <Bar
                  dataKey="repeatStudents"
                  name="Repeat Order"
                  stackId="enr"
                  fill="#8b5cf6"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={26}
                />
                {compareYoY && (
                  <Line
                    type="monotone"
                    dataKey="prevEnrollments"
                    name={`Pendaftar ${year - 1}`}
                    stroke="#f59e0b"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={false}
                  />
                )}
              </ComposedChart>
            </ChartFrame>
          ) : (
            <ChartFrame key="pipeline-chart" height={320}>
              <ComposedChart
                data={monthlySeries}
                margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 12 }}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E2E8F0",
                    boxShadow: "0 10px 15px -3px rgb(0 0 0 / 0.08)",
                    fontSize: "12px",
                  }}
                  labelStyle={{ fontWeight: 700, color: "#0F172A", marginBottom: "6px" }}
                  formatter={(value, name) => {
                    const label = String(name ?? "");
                    const num = Number(value ?? 0);
                    if (label.includes("%")) {
                      return [`${num.toFixed(1).replace(".", ",")}%`, label];
                    }
                    return [num.toLocaleString("id-ID"), label];
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                <Bar
                  dataKey="leads"
                  name="Leads Masuk"
                  fill="#94a3b8"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={20}
                />
                <Bar
                  dataKey="closing"
                  name="Closing"
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={20}
                />
                <Line
                  type="monotone"
                  dataKey="enrollments"
                  name="Pendaftar Aktif"
                  stroke="#4f46e5"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ChartFrame>
          )
        ) : (
          <div className="w-full h-[320px] bg-slate-50 border border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center text-slate-400 text-sm">
            <BarChart3 className="w-7 h-7 mb-2 opacity-30" />
            <p>Belum ada data pendaftar atau leads pada periode ini.</p>
          </div>
        )}
      </div>
    </div>
  );
}
