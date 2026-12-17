import { getServerSession } from "next-auth";
import { authOptions } from "../../../../lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "../../../../lib/prisma";
import { CRMTable } from "./CRMTable";
import { getBranchFilter } from "@/lib/actions/branch-actions";
import { normalizeWaToBaseLoginId, sanitizeDigits } from "@/lib/login-id";

export const metadata = {
  title: "CRM Leads | Admin",
  description: "Daftar Leads masuk",
};

export default async function CRMPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await getServerSession(authOptions);

  const CRM_ALLOWED = ["SUPER_ADMIN", "CS", "MARKETING"];
  if (!session?.user || !CRM_ALLOWED.includes(session.user.role as string)) {
    redirect("/admin");
  }

  const resolvedParams = await searchParams;
  const statusStr = resolvedParams.status as string | undefined;
  const searchQuery = resolvedParams.q as string | undefined;
  
  const pageParam = typeof resolvedParams.page === "string" ? parseInt(resolvedParams.page, 10) : 1;
  const page = !isNaN(pageParam) && pageParam > 0 ? pageParam : 1;
  const PAGE_SIZE = 50;
  const skip = (page - 1) * PAGE_SIZE;
  
  const branchFilter = await getBranchFilter();
  
  const whereClause: any = {
    ...branchFilter,
    ...(searchQuery ? {
      OR: [
        { name: { contains: searchQuery, mode: 'insensitive' } },
        { whatsapp: { contains: searchQuery } }
      ]
    } : {})
  };

  if (statusStr) {
    if (statusStr === "WAITING_CONFIRMATION") {
      whereClause.invoices = {
        some: { status: "WAITING_CONFIRMATION" }
      };
    } else {
      whereClause.status = statusStr;
    }
  }

  const [totalCount, leads] = await Promise.all([
    prisma.lead.count({ where: whereClause }),
    prisma.lead.findMany({
      where: whereClause,
      take: PAGE_SIZE,
      skip,
      include: {
        invoices: {
          select: {
            id: true,
            invoiceNumber: true,
            userId: true,
            programName: true,
            programType: true,
            durationOption: true,
            manualDiscount: true,
            amountDue: true,
            totalAmount: true,
            paidAmount: true,
            status: true,
            paymentProof: true,
            paymentMethod: true,
            studentData: true,
            cashflows: { select: { id: true } },
            user: {
              select: {
                id: true,
                name: true,
                loginId: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
      orderBy: { createdAt: "desc" },
    })
  ]);

  // Build lookup of existing STUDENT accounts per phone number (handles 08xx / 628xx formats)
  // so CS can explicitly pick Repeat Order (specific student) vs New Student / Sibling.
  const phoneLookupCandidates = new Set<string>();
  leads.forEach((l) => {
    const raw = (l.whatsapp || "").trim();
    const digits = sanitizeDigits(raw);
    const norm62 = normalizeWaToBaseLoginId(raw);
    if (raw) phoneLookupCandidates.add(raw);
    if (digits) phoneLookupCandidates.add(digits);
    if (norm62) {
      phoneLookupCandidates.add(norm62);
      if (norm62.startsWith("62")) {
        phoneLookupCandidates.add(`0${norm62.slice(2)}`);
      }
    }
  });

  const existingStudents =
    phoneLookupCandidates.size > 0
      ? await prisma.user.findMany({
          where: {
            phoneNumber: { in: Array.from(phoneLookupCandidates) },
            role: "STUDENT",
          },
          select: {
            id: true,
            name: true,
            loginId: true,
            phoneNumber: true,
          },
          orderBy: { createdAt: "asc" },
        })
      : [];

  const existingStudentsByPhone = new Map<
    string,
    { id: string; name: string; loginId: string }[]
  >();
  for (const st of existingStudents) {
    const key = normalizeWaToBaseLoginId(st.phoneNumber) || sanitizeDigits(st.phoneNumber);
    if (!key) continue;
    const list = existingStudentsByPhone.get(key) || [];
    list.push({ id: st.id, name: st.name, loginId: st.loginId });
    existingStudentsByPhone.set(key, list);
  }

  const leadsWithExistingStudents = leads.map((l) => {
    const key = normalizeWaToBaseLoginId(l.whatsapp) || sanitizeDigits(l.whatsapp);
    return {
      ...l,
      existingStudents: key ? existingStudentsByPhone.get(key) || [] : [],
    };
  });

  const totalPages = Math.ceil(totalCount / PAGE_SIZE) || 1;

  return (
    <div className="h-full animate-in fade-in duration-500 max-w-7xl mx-auto w-full flex flex-col">
      <CRMTable 
        initialLeads={leadsWithExistingStudents} 
        currentFilter={statusStr || "ALL"} 
        currentPage={page} 
        totalPages={totalPages} 
      />
    </div>
  );
}
