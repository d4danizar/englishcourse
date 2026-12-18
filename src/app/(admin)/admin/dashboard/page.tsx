import { getServerSession } from "next-auth";
import { authOptions } from "../../../../lib/auth";
import { redirect } from "next/navigation";
import DashboardClient from "./DashboardClient";

export const metadata = {
  title: "Dashboard Bisnis | Super Admin",
  description:
    "Laporan pendaftar komprehensif, analisis pengeluaran, pendapatan bersih, perbandingan YoY, dan export Excel.",
};

export default async function SuperAdminDashboard() {
  const session = await getServerSession(authOptions);

  // Gating access strictly to SUPER_ADMIN
  if (!session?.user || (session.user.role as string) !== "SUPER_ADMIN") {
    redirect("/admin/crm");
  }

  return (
    <div className="flex flex-col gap-6 max-w-[1440px] mx-auto w-full min-w-0 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Dashboard Bisnis
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-slate-900 text-white">
              Super Admin
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-500">
            Ringkasan eksekutif arus kas, pendapatan bersih, laporan pengeluaran, serta analitik
            pendaftar lintas program &amp; demografi.
          </p>
        </div>
      </div>

      <DashboardClient />
    </div>
  );
}
