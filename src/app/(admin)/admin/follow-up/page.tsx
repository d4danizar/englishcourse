import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getLeadsByMonth, getStaffListForFollowUp } from "./actions";
import CrmDashboardClient from "./CrmDashboardClient";

export const dynamic = "force-dynamic";

export default async function FollowUpPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }> | { month?: string; year?: string };
}) {
  const session = await getServerSession(authOptions);
  const resolvedParams = await Promise.resolve(searchParams);
  const currentDate = new Date();
  const month = resolvedParams?.month ? parseInt(resolvedParams.month) : currentDate.getMonth() + 1;
  const year = resolvedParams?.year ? parseInt(resolvedParams.year) : currentDate.getFullYear();

  const [leads, staffList] = await Promise.all([
    getLeadsByMonth(year, month),
    getStaffListForFollowUp(),
  ]);

  return (
    <div className="w-full max-w-full min-w-0 mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          📞 8-Step CS &amp; CRM Follow-Up Pipeline
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Tahap 1 (FU 1–3 oleh CS) &bull; Serah Terima Otomatis ke CRM (Ms. Niken) pada FU 3 &bull; Tahap 2 (FU 4–8 oleh CRM)
        </p>
      </div>
      <CrmDashboardClient
        currentMonth={month}
        currentYear={year}
        initialLeads={leads}
        staffList={staffList}
        currentUserRole={(session?.user?.role as string) || "CS"}
        currentUserName={session?.user?.name || "CS Staff"}
      />
    </div>
  );
}
