"use client";

import { useMemo, useState } from "react";
import { ArrowDownWideNarrow, CalendarClock, CreditCard, ReceiptText, Search } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCompactIDR,
  formatCurrencyIDR,
  formatPercent,
  type BreakdownItem,
  type ExpenseCategoryRow,
  type ExpenseTransactionRow,
} from "@/lib/dashboard-types";
import ChartFrame from "./ChartFrame";

interface ExpenseReportSectionProps {
  expenseByCategory: ExpenseCategoryRow[];
  expenseByPaymentMethod: BreakdownItem[];
  expenseTransactions: ExpenseTransactionRow[];
  totalExpense: number;
  isLoading: boolean;
}

const EXPENSE_COLORS = ["#f43f5e", "#f97316", "#eab308", "#8b5cf6", "#06b6d4", "#64748b"];

export default function ExpenseReportSection({
  expenseByCategory,
  expenseByPaymentMethod,
  expenseTransactions,
  totalExpense,
  isLoading,
}: ExpenseReportSectionProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"latest" | "largest">("latest");

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? expenseTransactions.filter(
          (tx) =>
            tx.description.toLowerCase().includes(q) ||
            tx.categoryLabel.toLowerCase().includes(q) ||
            tx.branchLabel.toLowerCase().includes(q) ||
            tx.paymentMethod.toLowerCase().includes(q)
        )
      : [...expenseTransactions];

    if (sortBy === "largest") {
      list.sort((a, b) => b.amount - a.amount);
    } else {
      list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }
    return list;
  }, [expenseTransactions, searchQuery, sortBy]);

  const formatDateShort = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left: Expense by Category Chart + Payment Methods (5 cols) */}
      <div className="xl:col-span-5 min-w-0 bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
              <ReceiptText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Pengeluaran per Kategori</h2>
              <p className="text-xs text-slate-500">Distribusi pos biaya &amp; metode bayar</p>
            </div>
          </div>
          <span
            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold whitespace-nowrap"
            title={formatCurrencyIDR(totalExpense)}
          >
            {formatCompactIDR(totalExpense)}
          </span>
        </div>

        {isLoading ? (
          <div className="w-full h-[260px] bg-slate-50 animate-pulse rounded-xl" />
        ) : expenseByCategory.length > 0 ? (
          <>
            <ChartFrame height={220}>
              <BarChart
                data={expenseByCategory}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                <XAxis
                  type="number"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 11 }}
                  tickFormatter={(val: number) => {
                    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(0)}Jt`;
                    if (val >= 1_000) return `${(val / 1_000).toFixed(0)}rb`;
                    return `${val}`;
                  }}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={110}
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
                    formatCurrencyIDR(Number(value ?? 0)),
                    "Total Pengeluaran",
                  ]}
                />
                <Bar dataKey="amount" radius={[0, 6, 6, 0]} maxBarSize={22}>
                  {expenseByCategory.map((entry, idx) => (
                    <Cell
                      key={entry.category}
                      fill={EXPENSE_COLORS[idx % EXPENSE_COLORS.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ChartFrame>

            {/* Category Percentage List */}
            <div className="flex flex-col gap-1.5">
              {expenseByCategory.map((cat, idx) => (
                <div
                  key={cat.category}
                  className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-100"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: EXPENSE_COLORS[idx % EXPENSE_COLORS.length],
                      }}
                    />
                    <span className="font-semibold text-slate-700 truncate">{cat.label}</span>
                    <span className="text-[11px] text-slate-400">({cat.count}x)</span>
                  </div>
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <span className="font-bold text-slate-900">
                      {formatCompactIDR(cat.amount)}
                    </span>
                    <span className="text-[11px] font-semibold text-rose-600 w-11 text-right">
                      {formatPercent(cat.sharePercent)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Payment Method Breakdown */}
            {expenseByPaymentMethod.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5" /> Metode Pembayaran Pengeluaran
                </p>
                <div className="flex flex-wrap gap-2">
                  {expenseByPaymentMethod.map((pm) => (
                    <div
                      key={pm.label}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center gap-1.5"
                    >
                      <span className="font-bold text-slate-700">{pm.label}</span>
                      <span className="text-slate-400">•</span>
                      <span className="font-semibold text-slate-900">
                        {formatCompactIDR(pm.amount || 0)}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        ({formatPercent(pm.sharePercent, 0)})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="w-full h-[260px] bg-slate-50 border border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center text-slate-400 text-sm">
            <ReceiptText className="w-7 h-7 mb-2 opacity-30" />
            <p>Belum ada catatan pengeluaran pada periode ini.</p>
          </div>
        )}
      </div>

      {/* Right: Rincian Transaksi Pengeluaran Table (7 cols) */}
      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col gap-4 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">Rincian Transaksi Pengeluaran</h2>
            <p className="text-xs text-slate-500">
              Menampilkan {filteredExpenses.length.toLocaleString("id-ID")} dari{" "}
              {expenseTransactions.length.toLocaleString("id-ID")} transaksi (export Excel memuat
              100% data)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari deskripsi / kategori..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 w-48 sm:w-52"
              />
            </div>

            {/* Sort toggle */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setSortBy("latest")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all ${
                  sortBy === "latest"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <CalendarClock className="w-3 h-3" /> Terbaru
              </button>
              <button
                type="button"
                onClick={() => setSortBy("largest")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all ${
                  sortBy === "largest"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <ArrowDownWideNarrow className="w-3 h-3" /> Terbesar
              </button>
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="w-full h-[320px] bg-slate-50 animate-pulse rounded-xl" />
        ) : filteredExpenses.length > 0 ? (
          <div className="w-full overflow-x-auto max-h-[380px] overflow-y-auto border border-slate-100 rounded-xl">
            <table className="w-full text-left border-collapse text-xs min-w-[640px]">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Tanggal</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Kategori</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Cabang</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Metode</th>
                  <th className="py-2.5 px-3 font-semibold">Deskripsi</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    Nominal
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredExpenses.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {formatDateShort(tx.date)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="inline-flex px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-semibold text-[11px]">
                        {tx.categoryLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {tx.branchLabel}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium text-[11px]">
                        {tx.paymentMethod}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 max-w-[240px]">
                      <p className="truncate" title={tx.description}>
                        {tx.description}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-rose-700 whitespace-nowrap">
                      {formatCurrencyIDR(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="w-full h-[260px] bg-slate-50 border border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center text-slate-400 text-sm">
            <Search className="w-6 h-6 mb-2 opacity-30" />
            <p>
              {searchQuery
                ? `Tidak ada pengeluaran yang cocok dengan "${searchQuery}".`
                : "Belum ada transaksi pengeluaran pada filter ini."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
