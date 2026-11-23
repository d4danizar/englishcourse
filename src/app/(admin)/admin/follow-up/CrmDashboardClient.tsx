"use client";

import React, {
  useState,
  useTransition,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { useRouter } from "next/navigation";
import {
  toggleFollowUpStep,
  updateLeadTemperature,
  manualHandoverToCrm,
  updateLeadFollowUpDetails,
  type LeadTemperatureOption,
  type RevenueCategoryOption,
} from "./actions";
import {
  MessageCircle,
  Pencil,
  Flame,
  ArrowRightLeft,
  Calendar,
  Search,
  X,
  Check,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

type BranchTabKey = "ALL" | "KARTASURA" | "CABANG_2";
type PipelineStageTabKey = "CS_STAGE" | "CRM_STAGE" | "CLOSED_STAGE" | "ALL";

const BRANCH_LABELS: Record<string, string> = {
  KARTASURA: "Kartasura",
  CABANG_2: "Serengan",
  CABANG_3: "Cabang 3",
};

const TEMPERATURE_OPTIONS: LeadTemperatureOption[] = [
  "Cold",
  "Warm",
  "Hot",
  "Closing",
  "Tidak Berminat",
  "Stop Kontak",
];

const TEMPERATURE_STYLES: Record<string, string> = {
  Cold: "bg-sky-50 text-sky-700 border-sky-200",
  Warm: "bg-amber-50 text-amber-700 border-amber-200",
  Hot: "bg-orange-100 text-orange-800 border-orange-300",
  Closing: "bg-emerald-100 text-emerald-800 border-emerald-300",
  "Tidak Berminat": "bg-rose-50 text-rose-700 border-rose-200",
  "Stop Kontak": "bg-slate-200 text-slate-700 border-slate-300",
};

const REVENUE_CATEGORIES: RevenueCategoryOption[] = [
  "CS - New",
  "CRM - Recovery",
  "CRM - Retention",
  "Repeat Order",
];

const PROGRAM_OPTIONS = [
  "Regular",
  "Fullday",
  "Asrama",
  "English on Saturday",
  "EFK",
  "EFT",
  "Kelas Private",
  "TOEFL Prep",
  "Holiday Kids - Fullday",
  "Holiday Kids - Camp",
  "Holiday Teens - Fullday",
  "Holiday Teens - Camp",
  "Membership",
];

const CLOSED_TEMPS = ["Closing", "Tidak Berminat", "Stop Kontak"];

function deriveTemperature(lead: any): LeadTemperatureOption {
  if (lead.leadTemperature && TEMPERATURE_OPTIONS.includes(lead.leadTemperature)) {
    return lead.leadTemperature as LeadTemperatureOption;
  }
  if (lead.status === "CLOSED_WON") return "Closing";
  if (lead.status === "CLOSED_LOST") return "Tidak Berminat";
  return "Cold";
}

function isClosedLead(lead: any): boolean {
  const temp = deriveTemperature(lead);
  return (
    CLOSED_TEMPS.includes(temp) ||
    lead.status === "CLOSED_WON" ||
    lead.status === "CLOSED_LOST"
  );
}

function isHandedOverToCrm(lead: any): boolean {
  return !!(
    lead.handoverAt ||
    lead.status === "CRM_FOLLOW_UP" ||
    lead.fu4At ||
    lead.fu5At ||
    lead.fu6At ||
    lead.fu7At ||
    lead.fu8At
  );
}

function formatCleanWaLink(rawPhone: string): string {
  const digits = (rawPhone || "").replace(/\D/g, "");
  if (!digits) return "#";
  const normalized = digits.startsWith("0")
    ? "62" + digits.slice(1)
    : digits.startsWith("62")
    ? digits
    : "62" + digits;
  return `https://wa.me/${normalized}`;
}

function extractIsoDate(val: any): string {
  if (!val) return "";
  try {
    return new Date(val).toISOString().split("T")[0];
  } catch {
    return "";
  }
}

function checkIsOverdue(dateVal: any): boolean {
  const iso = extractIsoDate(dateVal);
  if (!iso) return false;
  const todayIso = new Date().toISOString().split("T")[0];
  return iso <= todayIso;
}

interface LeadFollowUpRowProps {
  lead: any;
  isAdminOrManager: boolean;
  isPending: boolean;
  loadingStep: number | null;
  onToggleStep: (lead: any, step: number) => void;
  onTemperatureChange: (lead: any, newTemp: LeadTemperatureOption) => void;
  onManualHandover: (lead: any) => void;
  onOpenEdit: (lead: any) => void;
}

const LeadFollowUpRow = React.memo(function LeadFollowUpRow({
  lead,
  isAdminOrManager,
  isPending,
  loadingStep,
  onToggleStep,
  onTemperatureChange,
  onManualHandover,
  onOpenEdit,
}: LeadFollowUpRowProps) {
  const phone = lead.phone || lead.whatsapp || "";
  const branchCode = lead.branch || "KARTASURA";
  const isSerengan = branchCode === "CABANG_2";
  const temp = deriveTemperature(lead);
  const handedOver = isHandedOverToCrm(lead);
  const closed = isClosedLead(lead);
  const isHotProtectedInCs = temp === "Hot" && !handedOver && !closed;
  const nextDateVal = lead.nextFollowUpAt || lead.nextReminderDate;
  const overdue = checkIsOverdue(nextDateVal);

  const initialPicDisplay =
    lead.initialPicName || lead.assignee?.name || "Belum ditentukan";
  const currentPicDisplay =
    lead.currentPicName ||
    (handedOver ? "Miss Niken" : lead.initialPicName || lead.assignee?.name || "CS");

  return (
    <tr
      className={`transition-colors hover:bg-slate-50/70 ${
        temp === "Closing" ? "bg-emerald-50/40" : ""
      }`}
    >
      {/* 1. Lead & Cabang */}
      <td className="px-3 py-3 align-top">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-bold text-slate-900 text-sm">{lead.name}</span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                isSerengan
                  ? "bg-purple-50 text-purple-700 border-purple-200"
                  : "bg-blue-50 text-blue-700 border-blue-200"
              }`}
            >
              {BRANCH_LABELS[branchCode] || branchCode}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap">
            <span>{phone || "-"}</span>
            {phone && (
              <a
                href={formatCleanWaLink(phone)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 font-bold text-[10px] whitespace-nowrap transition-colors"
                title="Chat via WhatsApp"
              >
                <MessageCircle className="w-3 h-3 shrink-0" />
                Chat WA
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1 mt-0.5">
            <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded whitespace-nowrap">
              Sumber: {lead.discoverySource || lead.source || "ORGANIC"}
            </span>
            {lead.programInterest && (
              <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded whitespace-nowrap">
                Minat: {lead.programInterest}
              </span>
            )}
          </div>
        </div>
      </td>

      {/* 2. PIC Awal & Saat Ini */}
      <td className="px-3 py-3 align-top">
        <div className="flex flex-col gap-1 text-xs whitespace-nowrap">
          <div className="text-slate-500">
            PIC Awal:{" "}
            <span className="font-semibold text-slate-800">{initialPicDisplay}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">PIC Saat Ini:</span>
            <span
              className={`font-bold px-2 py-0.5 rounded-md text-[11px] whitespace-nowrap ${
                handedOver
                  ? "bg-purple-100 text-purple-800 border border-purple-200"
                  : "bg-blue-50 text-blue-700 border border-blue-200"
              }`}
            >
              {currentPicDisplay}
            </span>
          </div>
          {lead.handoverAt && (
            <span className="text-[10px] text-purple-600 font-medium">
              Serah Terima:{" "}
              {new Date(lead.handoverAt).toLocaleDateString("id-ID", {
                day: "numeric",
                month: "short",
              })}
            </span>
          )}
        </div>
      </td>

      {/* 3. Status / Temperature & Revenue Badge */}
      <td className="px-3 py-3 align-top">
        <div className="flex flex-col gap-1.5 items-start">
          <select
            value={temp}
            onChange={(e) =>
              onTemperatureChange(lead, e.target.value as LeadTemperatureOption)
            }
            className={`w-32 text-xs font-bold px-2.5 py-1.5 rounded-xl border outline-none cursor-pointer transition-colors ${
              TEMPERATURE_STYLES[temp] ||
              "bg-slate-100 text-slate-700 border-slate-200"
            }`}
          >
            {TEMPERATURE_OPTIONS.map((opt) => (
              <option
                key={opt}
                value={opt}
                className="bg-white text-slate-800 font-semibold"
              >
                {opt === "Hot" ? "🔥 Hot" : opt}
              </option>
            ))}
          </select>

          {isHotProtectedInCs && (
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-orange-800 bg-orange-100/80 border border-orange-300 px-2 py-0.5 rounded-full whitespace-nowrap">
              <Flame className="w-3 h-3 text-orange-600 shrink-0" />
              Hot Lead (Tetap di CS)
            </span>
          )}

          {lead.revenueCategory && (
            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md whitespace-nowrap">
              💰 {lead.revenueCategory}
            </span>
          )}
        </div>
      </td>

      {/* 4. Interactive 8-Step FU Stepper */}
      <td className="px-3 py-3 align-top">
        <div className="flex items-center gap-1 whitespace-nowrap">
          {/* CS Steps 1 - 3 */}
          {[1, 2, 3].map((step) => {
            const completedAt = lead[`fu${step}At`];
            const isDone = !!completedAt;
            const isLoading = loadingStep === step;
            const titleStr = isDone
              ? `FU ${step} (CS) selesai: ${new Date(completedAt).toLocaleString(
                  "id-ID"
                )}`
              : `Klik untuk tandai FU ${step} (CS)`;

            return (
              <button
                key={step}
                type="button"
                onClick={() => onToggleStep(lead, step)}
                disabled={isLoading}
                title={titleStr}
                className={`w-7 h-7 rounded-md text-xs font-semibold flex items-center justify-center border shrink-0 transition-all ${
                  isDone
                    ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                    : "bg-white text-blue-700 border-blue-200 hover:bg-blue-50"
                }`}
              >
                {isLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : step}
              </button>
            );
          })}

          <div className="h-4 w-px bg-gray-200 mx-1 shrink-0" />

          {/* CRM Steps 4 - 8 */}
          {[4, 5, 6, 7, 8].map((step) => {
            const completedAt = lead[`fu${step}At`];
            const isDone = !!completedAt;
            const isLoading = loadingStep === step;
            const titleStr = isDone
              ? `FU ${step} (CRM) selesai: ${new Date(completedAt).toLocaleString(
                  "id-ID"
                )}`
              : `Klik untuk tandai FU ${step} (CRM)`;

            return (
              <button
                key={step}
                type="button"
                onClick={() => onToggleStep(lead, step)}
                disabled={isLoading}
                title={titleStr}
                className={`w-7 h-7 rounded-md text-xs font-semibold flex items-center justify-center border shrink-0 transition-all ${
                  isDone
                    ? "bg-purple-600 text-white border-purple-600 shadow-sm"
                    : "bg-white text-purple-700 border-purple-200 hover:bg-purple-50"
                }`}
              >
                {isLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : step}
              </button>
            );
          })}
        </div>
      </td>

      {/* 5. Tindak Lanjut & Catatan */}
      <td className="px-3 py-3 align-top max-w-[200px]">
        <div className="flex flex-col gap-1 text-xs max-w-[200px]">
          {nextDateVal ? (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`font-bold px-2 py-0.5 rounded-md border text-[11px] ${
                  overdue
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                📅{" "}
                {new Date(nextDateVal).toLocaleDateString("id-ID", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
              {overdue && (
                <span className="text-[10px] font-extrabold text-rose-600 uppercase">
                  Due!
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 italic text-[11px] whitespace-nowrap">
              Belum ada jadwal FU
            </span>
          )}

          {lead.nextFollowUpNote && (
            <p
              className="text-indigo-700 font-semibold truncate"
              title={lead.nextFollowUpNote}
            >
              ➔ {lead.nextFollowUpNote}
            </p>
          )}

          {lead.notes ? (
            <p className="text-slate-600 line-clamp-2 break-words" title={lead.notes}>
              {lead.notes}
            </p>
          ) : (
            !lead.nextFollowUpNote && (
              <span className="text-slate-400 text-[11px]">-</span>
            )
          )}
        </div>
      </td>

      {/* 6. Aksi (Sticky Right) */}
      <td className="sticky right-0 z-10 bg-white px-3 py-3 pr-4 align-top text-right whitespace-nowrap shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={() => onOpenEdit(lead)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 whitespace-nowrap transition-colors"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            Detail / Edit
          </button>

          {isHotProtectedInCs && isAdminOrManager && (
            <button
              type="button"
              onClick={() => onManualHandover(lead)}
              disabled={isPending}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 whitespace-nowrap transition-colors"
              title="Override Super Admin: Serahkan Hot Lead ini ke CRM (Ms. Niken)"
            >
              <ArrowRightLeft className="w-3 h-3 shrink-0" />
              Ambil Alih ke CRM
            </button>
          )}
        </div>
      </td>
    </tr>
  );
});

export default function CrmDashboardClient({
  initialLeads,
  currentMonth,
  currentYear,
  staffList = [],
  currentUserRole = "CS",
  currentUserName = "CS Staff",
}: {
  initialLeads: any[];
  currentMonth: number;
  currentYear: number;
  staffList?: { id: string; name: string; role: string; branch: string }[];
  currentUserRole?: string;
  currentUserName?: string;
}) {
  const router = useRouter();
  const [leads, setLeads] = useState<any[]>(initialLeads);
  const [isPending, startTransition] = useTransition();
  const [loadingLeadStep, setLoadingLeadStep] = useState<{
    leadId: string;
    step: number;
  } | null>(null);

  useEffect(() => {
    setLeads(initialLeads);
  }, [initialLeads]);

  // Filter & Search States (Search input is debounced 200ms)
  const [selectedBranch, setSelectedBranch] = useState<BranchTabKey>("ALL");
  const [selectedStageTab, setSelectedStageTab] =
    useState<PipelineStageTabKey>("CS_STAGE");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [reminderDateFilter, setReminderDateFilter] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Pagination States (Applied ONLY AFTER filtering/searching the ENTIRE dataset)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(50);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    debouncedSearch,
    selectedBranch,
    selectedStageTab,
    reminderDateFilter,
    currentMonth,
    currentYear,
    pageSize,
  ]);

  // Quick Edit Modal State
  const [editingLead, setEditingLead] = useState<any | null>(null);
  const [editProgramInterest, setEditProgramInterest] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editInitialPic, setEditInitialPic] = useState("");
  const [editCurrentPic, setEditCurrentPic] = useState("");
  const [editTemperature, setEditTemperature] =
    useState<LeadTemperatureOption>("Cold");
  const [editRevenueCategory, setEditRevenueCategory] = useState("");
  const [editNextFollowUpAt, setEditNextFollowUpAt] = useState("");
  const [editNextFollowUpNote, setEditNextFollowUpNote] = useState("");
  const [editDiscoverySource, setEditDiscoverySource] = useState("");
  const [isSavingModal, setIsSavingModal] = useState(false);

  const isAdminOrManager = ["SUPER_ADMIN", "MANAGER"].includes(currentUserRole);

  const handleMonthYearChange = (newMonth: number, newYear: number) => {
    router.push(`/admin/follow-up?month=${newMonth}&year=${newYear}`);
  };

  // Optimistic toggle of FU 1-8 pill (Stable callback for React.memo rows)
  const handleToggleStep = useCallback(
    (lead: any, step: number) => {
      setLoadingLeadStep({ leadId: lead.id, step });

      const fieldName = `fu${step}At`;
      const isCurrentlyChecked = !!lead[fieldName];
      const optimisticDate = isCurrentlyChecked ? null : new Date().toISOString();
      const temp = deriveTemperature(lead);
      const shouldAutoHandover =
        step === 3 &&
        !isCurrentlyChecked &&
        temp !== "Hot" &&
        !CLOSED_TEMPS.includes(temp) &&
        !lead.handoverAt;

      setLeads((prev) =>
        prev.map((item) => {
          if (item.id !== lead.id) return item;
          return {
            ...item,
            [fieldName]: optimisticDate,
            ...(step <= 3 && !isCurrentlyChecked && !item.initialPicName
              ? { initialPicName: currentUserName }
              : {}),
            ...(shouldAutoHandover
              ? {
                  handoverAt: new Date().toISOString(),
                  currentPicName: "Miss Niken",
                  status: "CRM_FOLLOW_UP",
                }
              : {}),
          };
        })
      );

      startTransition(async () => {
        try {
          const res = await toggleFollowUpStep(lead.id, step);
          if (res.error) {
            alert(res.error);
            router.refresh();
          } else if (res.lead) {
            setLeads((prev) =>
              prev.map((item) =>
                item.id === lead.id ? { ...item, ...res.lead } : item
              )
            );
          }
        } finally {
          setLoadingLeadStep(null);
        }
      });
    },
    [currentUserName, router]
  );

  // Inline temperature dropdown change (Stable callback for React.memo rows)
  const handleTemperatureChange = useCallback(
    (lead: any, newTemp: LeadTemperatureOption) => {
      const usedCrm = isHandedOverToCrm(lead);
      const autoRev =
        newTemp === "Closing" && !lead.revenueCategory
          ? usedCrm
            ? "CRM - Recovery"
            : "CS - New"
          : lead.revenueCategory;

      setLeads((prev) =>
        prev.map((item) =>
          item.id === lead.id
            ? {
                ...item,
                leadTemperature: newTemp,
                revenueCategory: autoRev,
                status:
                  newTemp === "Closing"
                    ? "CLOSED_WON"
                    : newTemp === "Tidak Berminat" || newTemp === "Stop Kontak"
                    ? "CLOSED_LOST"
                    : item.status,
              }
            : item
        )
      );

      startTransition(async () => {
        const res = await updateLeadTemperature(lead.id, newTemp);
        if (res.error) {
          alert(res.error);
          router.refresh();
        } else if (res.lead) {
          setLeads((prev) =>
            prev.map((item) =>
              item.id === lead.id ? { ...item, ...res.lead } : item
            )
          );
        }
      });
    },
    [router]
  );

  // Manual Handover Override for Hot Leads (Stable callback for React.memo rows)
  const handleManualHandover = useCallback((lead: any) => {
    if (
      !window.confirm(
        `Serahkan Hot Lead "${lead.name}" ke CRM (Ms. Niken) untuk tahap FU 4–8?`
      )
    ) {
      return;
    }

    startTransition(async () => {
      const res = await manualHandoverToCrm(lead.id);
      if (res.error) {
        alert(res.error);
      } else if (res.lead) {
        setLeads((prev) =>
          prev.map((item) =>
            item.id === lead.id ? { ...item, ...res.lead } : item
          )
        );
      }
    });
  }, []);

  // Open Quick Edit Modal (Stable callback for React.memo rows)
  const openEditModal = useCallback((lead: any) => {
    const temp = deriveTemperature(lead);
    const usedCrm = isHandedOverToCrm(lead);
    setEditingLead(lead);
    setEditProgramInterest(lead.programInterest || "");
    setEditNotes(lead.notes || "");
    setEditInitialPic(lead.initialPicName || lead.assignee?.name || "");
    setEditCurrentPic(
      lead.currentPicName || (usedCrm ? "Miss Niken" : lead.initialPicName || "")
    );
    setEditTemperature(temp);
    setEditRevenueCategory(
      lead.revenueCategory ||
        (temp === "Closing" ? (usedCrm ? "CRM - Recovery" : "CS - New") : "")
    );
    setEditNextFollowUpAt(
      extractIsoDate(lead.nextFollowUpAt || lead.nextReminderDate)
    );
    setEditNextFollowUpNote(lead.nextFollowUpNote || "");
    setEditDiscoverySource(lead.discoverySource || lead.source || "");
  }, []);

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLead) return;
    setIsSavingModal(true);

    try {
      const res = await updateLeadFollowUpDetails(editingLead.id, {
        programInterest: editProgramInterest || null,
        notes: editNotes || null,
        initialPicName: editInitialPic || null,
        currentPicName: editCurrentPic || null,
        leadTemperature: editTemperature,
        revenueCategory: editRevenueCategory || null,
        nextFollowUpAt: editNextFollowUpAt || null,
        nextFollowUpNote: editNextFollowUpNote || null,
        discoverySource: editDiscoverySource || null,
      });

      if (res.error) {
        alert(res.error);
      } else if (res.lead) {
        setLeads((prev) =>
          prev.map((item) =>
            item.id === editingLead.id ? { ...item, ...res.lead } : item
          )
        );
        setEditingLead(null);
      }
    } finally {
      setIsSavingModal(false);
    }
  };

  // =========================================================================
  // STRICT EXECUTION ORDER:
  // 1) Filter & Search across the ENTIRE `leads` array inside useMemo
  // 2) Compute Branch & Pipeline Stage counts on the full filtered dataset
  // 3) Paginate LAST into `paginatedLeads`
  // =========================================================================

  // Step 1: Search Query + Reminder Date across ALL leads
  const searchAndDateMatched = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    return leads.filter((lead) => {
      const phoneStr = (lead.phone || lead.whatsapp || "").toLowerCase();
      const matchesSearch =
        !query ||
        lead.name?.toLowerCase().includes(query) ||
        phoneStr.includes(query) ||
        lead.programInterest?.toLowerCase().includes(query) ||
        lead.initialPicName?.toLowerCase().includes(query) ||
        lead.currentPicName?.toLowerCase().includes(query) ||
        lead.assignee?.name?.toLowerCase().includes(query) ||
        lead.discoverySource?.toLowerCase().includes(query) ||
        lead.source?.toLowerCase().includes(query) ||
        lead.notes?.toLowerCase().includes(query);

      const leadReminderDate = extractIsoDate(
        lead.nextFollowUpAt || lead.nextReminderDate
      );
      const matchesDate =
        !reminderDateFilter || leadReminderDate === reminderDateFilter;

      return matchesSearch && matchesDate;
    });
  }, [leads, debouncedSearch, reminderDateFilter]);

  // Step 2: Branch Counts & Branch Filter across ALL matched leads
  const branchCounts = useMemo(() => {
    const counts = {
      ALL: searchAndDateMatched.length,
      KARTASURA: 0,
      CABANG_2: 0,
    };
    for (const lead of searchAndDateMatched) {
      const b = lead.branch || "KARTASURA";
      if (b === "CABANG_2") counts.CABANG_2++;
      else counts.KARTASURA++;
    }
    return counts;
  }, [searchAndDateMatched]);

  const branchMatched = useMemo(() => {
    if (selectedBranch === "ALL") return searchAndDateMatched;
    return searchAndDateMatched.filter((lead) => {
      const b = lead.branch || "KARTASURA";
      return b === selectedBranch;
    });
  }, [searchAndDateMatched, selectedBranch]);

  // Step 3: Pipeline Stage Counts & Stage Filter across ALL branch-matched leads
  const stageCounts = useMemo(() => {
    const counts = {
      CS_STAGE: 0,
      CRM_STAGE: 0,
      CLOSED_STAGE: 0,
      ALL: branchMatched.length,
    };
    for (const lead of branchMatched) {
      if (isClosedLead(lead)) {
        counts.CLOSED_STAGE++;
      } else if (isHandedOverToCrm(lead)) {
        counts.CRM_STAGE++;
      } else {
        counts.CS_STAGE++;
      }
    }
    return counts;
  }, [branchMatched]);

  const filteredLeads = useMemo(() => {
    if (selectedStageTab === "ALL") return branchMatched;
    return branchMatched.filter((lead) => {
      const closed = isClosedLead(lead);
      const handedOver = isHandedOverToCrm(lead);

      if (selectedStageTab === "CLOSED_STAGE") return closed;
      if (selectedStageTab === "CRM_STAGE") return !closed && handedOver;
      if (selectedStageTab === "CS_STAGE") return !closed && !handedOver;
      return true;
    });
  }, [branchMatched, selectedStageTab]);

  // Step 4: Paginate LAST (only slice after full filtering & searching)
  const totalFilteredCount = filteredLeads.length;
  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalFilteredCount);

  const paginatedLeads = useMemo(() => {
    return filteredLeads.slice(startIndex, startIndex + pageSize);
  }, [filteredLeads, startIndex, pageSize]);

  // =========================================================================
  // ZERO-STATE DOM-REF HORIZONTAL SCROLL SYNC (No useState inside onScroll)
  // =========================================================================
  const topScrollRef = useRef<HTMLDivElement | null>(null);
  const topScrollSpacerRef = useRef<HTMLDivElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const sliderInputRef = useRef<HTMLInputElement | null>(null);
  const isSyncingScroll = useRef(false);

  const syncScrollMetricsToDom = useCallback(() => {
    const container = tableScrollRef.current;
    const tbl = tableRef.current;
    const spacer = topScrollSpacerRef.current;
    const slider = sliderInputRef.current;
    if (!container) return;

    const fullW = Math.max(tbl ? tbl.scrollWidth : container.scrollWidth, 1150);
    if (spacer) {
      spacer.style.width = `${fullW}px`;
    }

    const maxS = Math.max(0, container.scrollWidth - container.clientWidth);
    if (slider) {
      slider.max = String(Math.max(1, maxS));
      slider.value = String(Math.min(container.scrollLeft, Math.max(1, maxS)));
      slider.disabled = maxS <= 0;
    }
  }, []);

  useEffect(() => {
    syncScrollMetricsToDom();
    window.addEventListener("resize", syncScrollMetricsToDom);
    return () => window.removeEventListener("resize", syncScrollMetricsToDom);
  }, [
    syncScrollMetricsToDom,
    paginatedLeads.length,
    selectedStageTab,
    selectedBranch,
  ]);

  const handleTopScroll = useCallback(() => {
    if (isSyncingScroll.current) return;
    const topEl = topScrollRef.current;
    const tableEl = tableScrollRef.current;
    const sliderEl = sliderInputRef.current;
    if (!topEl || !tableEl) return;

    isSyncingScroll.current = true;
    tableEl.scrollLeft = topEl.scrollLeft;
    if (sliderEl) {
      sliderEl.value = String(topEl.scrollLeft);
    }
    requestAnimationFrame(() => {
      isSyncingScroll.current = false;
    });
  }, []);

  const handleTableScroll = useCallback(() => {
    if (isSyncingScroll.current) return;
    const topEl = topScrollRef.current;
    const tableEl = tableScrollRef.current;
    const sliderEl = sliderInputRef.current;
    if (!tableEl) return;

    isSyncingScroll.current = true;
    if (topEl) {
      topEl.scrollLeft = tableEl.scrollLeft;
    }
    if (sliderEl) {
      sliderEl.value = String(tableEl.scrollLeft);
    }
    requestAnimationFrame(() => {
      isSyncingScroll.current = false;
    });
  }, []);

  const handleSliderInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newScrollLeft = Number(e.target.value);
      const topEl = topScrollRef.current;
      const tableEl = tableScrollRef.current;
      if (tableEl) tableEl.scrollLeft = newScrollLeft;
      if (topEl) topEl.scrollLeft = newScrollLeft;
    },
    []
  );

  const nudgeScroll = useCallback((delta: number) => {
    const tableEl = tableScrollRef.current;
    const topEl = topScrollRef.current;
    const sliderEl = sliderInputRef.current;
    if (!tableEl) return;

    const maxS = Math.max(0, tableEl.scrollWidth - tableEl.clientWidth);
    const target = Math.min(Math.max(0, tableEl.scrollLeft + delta), maxS);
    tableEl.scrollLeft = target;
    if (topEl) topEl.scrollLeft = target;
    if (sliderEl) sliderEl.value = String(target);
  }, []);

  return (
    <div className="flex flex-col gap-5 w-full max-w-full min-w-0">
      {/* Top Control Card: Stage Tabs (Row 1) + Branch Pills & Date/Search Filters (Row 2) */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200 flex flex-col gap-3.5">
        {/* Row 1: Pipeline Stage Tabs ONLY */}
        <div className="flex items-center gap-2 overflow-x-auto pb-3 border-b border-gray-100">
          {(
            [
              {
                key: "CS_STAGE",
                label: "Tahap CS (FU 1–3)",
                count: stageCounts.CS_STAGE,
                activeCls: "bg-blue-600 text-white shadow-sm",
              },
              {
                key: "CRM_STAGE",
                label: "Tahap CRM (FU 4–8)",
                count: stageCounts.CRM_STAGE,
                activeCls: "bg-purple-600 text-white shadow-sm",
              },
              {
                key: "CLOSED_STAGE",
                label: "Selesai / Closing",
                count: stageCounts.CLOSED_STAGE,
                activeCls: "bg-emerald-600 text-white shadow-sm",
              },
              {
                key: "ALL",
                label: "Semua Leads",
                count: stageCounts.ALL,
                activeCls: "bg-indigo-600 text-white shadow-sm",
              },
            ] as {
              key: PipelineStageTabKey;
              label: string;
              count: number;
              activeCls: string;
            }[]
          ).map((sTab) => {
            const active = selectedStageTab === sTab.key;
            return (
              <button
                key={sTab.key}
                type="button"
                onClick={() => setSelectedStageTab(sTab.key)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                  active
                    ? sTab.activeCls
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200"
                }`}
              >
                <span>{sTab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white text-slate-600 border border-slate-200"
                  }`}
                >
                  {sTab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Row 2: Branch Filter (Left) + Month/Year, Reminder Date, and Search (Right) */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Left: Branch Pill Tabs */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mr-1 whitespace-nowrap">
              CABANG:
            </span>
            {(
              [
                { key: "ALL", label: "Semua Cabang", count: branchCounts.ALL },
                {
                  key: "KARTASURA",
                  label: "Kartasura",
                  count: branchCounts.KARTASURA,
                },
                {
                  key: "CABANG_2",
                  label: "Serengan",
                  count: branchCounts.CABANG_2,
                },
              ] as { key: BranchTabKey; label: string; count: number }[]
            ).map((bTab) => {
              const active = selectedBranch === bTab.key;
              return (
                <button
                  key={bTab.key}
                  type="button"
                  onClick={() => setSelectedBranch(bTab.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                    active
                      ? "bg-slate-900 text-white shadow-sm"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200"
                  }`}
                >
                  <span>{bTab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-600 border border-slate-200"
                    }`}
                  >
                    {bTab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right: Month/Year, Jadwal FU Date Filter, and Debounced Search Input */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={currentMonth}
              onChange={(e) =>
                handleMonthYearChange(Number(e.target.value), currentYear)
              }
              className="border border-slate-200 bg-slate-50 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {[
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
              ].map((monthName, index) => (
                <option key={index + 1} value={index + 1}>
                  {monthName}
                </option>
              ))}
            </select>

            <select
              value={currentYear}
              onChange={(e) =>
                handleMonthYearChange(currentMonth, Number(e.target.value))
              }
              className="border border-slate-200 bg-slate-50 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {[currentYear - 1, currentYear, currentYear + 1].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-xs font-semibold text-slate-500">
                Jadwal FU:
              </span>
              <input
                type="date"
                value={reminderDateFilter}
                onChange={(e) => setReminderDateFilter(e.target.value)}
                className="bg-transparent text-xs font-medium text-slate-800 outline-none"
                title="Filter berdasarkan Tanggal Tindak Lanjut Berikutnya"
              />
              {reminderDateFilter && (
                <button
                  type="button"
                  onClick={() => setReminderDateFilter("")}
                  className="text-xs font-bold text-rose-500 hover:text-rose-700 ml-1"
                >
                  Reset
                </button>
              )}
            </div>

            {/* Debounced Search Input (Searches across 100% of leads before pagination) */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Cari nama, WA, program, PIC..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setDebouncedSearch("");
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  title="Reset pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Follow-Up Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden w-full max-w-full min-w-0">
        {/* Top Horizontal Scroll Control Bar + Synced Top Scrollbar (DOM-Ref Synced) */}
        <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                Geser Tabel (Horizontal Slider):
              </span>
              <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                {totalFilteredCount === 0
                  ? "Menampilkan 0 dari 0 leads"
                  : `Menampilkan ${startIndex + 1}–${endIndex} dari ${totalFilteredCount} leads`}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-1 max-w-md">
              <button
                type="button"
                onClick={() => nudgeScroll(-240)}
                className="p-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors"
                title="Geser Kiri"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <input
                ref={sliderInputRef}
                type="range"
                min={0}
                defaultValue={0}
                onChange={handleSliderInput}
                className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600 disabled:opacity-40"
                aria-label="Geser tabel ke kiri atau kanan"
              />
              <button
                type="button"
                onClick={() => nudgeScroll(240)}
                className="p-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors"
                title="Geser Kanan"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Synced Native Top Scrollbar */}
          <div
            ref={topScrollRef}
            onScroll={handleTopScroll}
            className="w-full overflow-x-auto overflow-y-hidden h-3 rounded-full bg-slate-100/70"
          >
            <div
              ref={topScrollSpacerRef}
              style={{ width: "1150px", height: "1px" }}
            />
          </div>
        </div>

        {/* Main Scrollable Table Container */}
        <div
          ref={tableScrollRef}
          onScroll={handleTableScroll}
          className="w-full overflow-x-auto pb-2"
        >
          <table
            ref={tableRef}
            className="min-w-[1150px] w-full divide-y divide-slate-200 text-left"
          >
            <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="px-3 py-3 whitespace-nowrap">Lead &amp; Cabang</th>
                <th className="px-3 py-3 whitespace-nowrap">
                  PIC Awal &amp; Saat Ini
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  Status / Temperature
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span>PROGRESS FU (1–8)</span>
                    <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                      CS 1–3
                    </span>
                    <span className="text-[10px] font-semibold text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded">
                      CRM 4–8
                    </span>
                  </div>
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  Tindak Lanjut &amp; Catatan
                </th>
                <th className="sticky right-0 z-10 bg-slate-50 px-3 py-3 pr-4 text-right whitespace-nowrap shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {paginatedLeads.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-12 text-center text-sm font-medium text-slate-500"
                  >
                    Tidak ada data lead pada filter tahapan / cabang ini.
                  </td>
                </tr>
              ) : (
                paginatedLeads.map((lead) => (
                  <LeadFollowUpRow
                    key={lead.id}
                    lead={lead}
                    isAdminOrManager={isAdminOrManager}
                    isPending={isPending}
                    loadingStep={
                      loadingLeadStep?.leadId === lead.id
                        ? loadingLeadStep.step
                        : null
                    }
                    onToggleStep={handleToggleStep}
                    onTemperatureChange={handleTemperatureChange}
                    onManualHandover={handleManualHandover}
                    onOpenEdit={openEditModal}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Bottom Pagination Bar */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="font-semibold">
              {totalFilteredCount === 0
                ? "Menampilkan 0 dari 0 leads"
                : `Menampilkan ${startIndex + 1}–${endIndex} dari ${totalFilteredCount} leads`}
            </span>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Baris per halaman:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="border border-slate-200 bg-white px-2 py-1 rounded-lg text-xs font-bold text-slate-700 outline-none focus:border-indigo-500"
              >
                {[25, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={safeCurrentPage <= 1}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>

            <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 whitespace-nowrap">
              Halaman {safeCurrentPage} dari {totalPages}
            </span>

            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safeCurrentPage >= totalPages}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Quick Edit / Detail Modal */}
      {editingLead && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Detail &amp; Tindak Lanjut Lead
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingLead.name} &bull;{" "}
                  {editingLead.phone || editingLead.whatsapp}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingLead(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveEditModal}
              className="p-6 overflow-y-auto flex flex-col gap-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Program Minat */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600 uppercase">
                    Program Minat
                  </label>
                  <select
                    value={editProgramInterest}
                    onChange={(e) => setEditProgramInterest(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-indigo-500"
                  >
                    <option value="">-- Pilih Program Minat --</option>
                    {PROGRAM_OPTIONS.map((prog) => (
                      <option key={prog} value={prog}>
                        {prog}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Status / Temperature */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600 uppercase">
                    Status / Temperature
                  </label>
                  <select
                    value={editTemperature}
                    onChange={(e) => {
                      const val = e.target.value as LeadTemperatureOption;
                      setEditTemperature(val);
                      if (val === "Closing" && !editRevenueCategory) {
                        const usedCrm = isHandedOverToCrm(editingLead);
                        setEditRevenueCategory(
                          usedCrm ? "CRM - Recovery" : "CS - New"
                        );
                      }
                    }}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:border-indigo-500"
                  >
                    {TEMPERATURE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                {/* PIC Awal (CS) */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600 uppercase">
                    PIC Awal (CS)
                  </label>
                  <input
                    type="text"
                    list="staff-pic-list"
                    placeholder="Contoh: Miss Putri / Miss Imel"
                    value={editInitialPic}
                    onChange={(e) => setEditInitialPic(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>

                {/* PIC Saat Ini (CRM / CS) */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600 uppercase">
                    PIC Saat Ini
                  </label>
                  <input
                    type="text"
                    list="staff-pic-list"
                    placeholder="Contoh: Miss Niken"
                    value={editCurrentPic}
                    onChange={(e) => setEditCurrentPic(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>

                <datalist id="staff-pic-list">
                  <option value="Miss Putri" />
                  <option value="Miss Imel" />
                  <option value="Miss Niken" />
                  {staffList.map((st) => (
                    <option key={st.id} value={st.name} />
                  ))}
                </datalist>

                {/* Kategori Omzet */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600 uppercase">
                    Kategori Omzet
                  </label>
                  <select
                    value={editRevenueCategory}
                    onChange={(e) => setEditRevenueCategory(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-indigo-500"
                  >
                    <option value="">-- Belum Ditentukan --</option>
                    {REVENUE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sumber Lead */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-600 uppercase">
                    Sumber Lead
                  </label>
                  <input
                    type="text"
                    placeholder="Meta Ads / Instagram / Organic..."
                    value={editDiscoverySource}
                    onChange={(e) => setEditDiscoverySource(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Kendala / Catatan */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-slate-600 uppercase">
                  Kendala / Catatan Percakapan
                </label>
                <textarea
                  rows={3}
                  placeholder="Catat hasil follow-up, kendala jadwal/biaya, atau kebutuhan calon siswa..."
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-indigo-500"
                />
              </div>

              {/* Tindak Lanjut Berikutnya (Jadwal + Rencana) */}
              {!CLOSED_TEMPS.includes(editTemperature) && (
                <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-100 flex flex-col gap-3">
                  <span className="text-xs font-extrabold text-indigo-900 uppercase tracking-wider">
                    ⏰ Tindak Lanjut Berikutnya (Reminder)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-semibold text-indigo-800">
                        Tanggal Follow-Up Berikutnya
                      </label>
                      <input
                        type="date"
                        value={editNextFollowUpAt}
                        onChange={(e) => setEditNextFollowUpAt(e.target.value)}
                        className="w-full p-2 bg-white border border-indigo-200 rounded-lg text-sm font-medium text-slate-800 outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-semibold text-indigo-800">
                        Rencana Tindak Lanjut
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Kirim brosur promo / hubungi gajian"
                        value={editNextFollowUpNote}
                        onChange={(e) => setEditNextFollowUpNote(e.target.value)}
                        className="w-full p-2 bg-white border border-indigo-200 rounded-lg text-sm font-medium text-slate-800 outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingLead(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingModal}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
                >
                  {isSavingModal ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  {isSavingModal ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
