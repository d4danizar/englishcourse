"use client";

import { useState, useTransition, useMemo, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { addDays, addMonths, format } from "date-fns";
import { 
  Users, 
  Search, 
  Download, 
  Plus, 
  ShieldCheck, 
  GraduationCap, 
  BookOpen,
  MoreVertical,
  RefreshCcw,
  X,
  Loader2,
  Pencil,
  Key,
  Trash2,
  Eye
} from "lucide-react";
import Link from "next/link";
import { createUser, editUser, resetPassword, deleteUser, renewStudent } from "./actions";
import { ActionDropdown } from "../../../../components/ui/ActionDropdown";
import { CLASS_TIME_SLOTS } from "@/constants/schedules";
import { calculateExtendedEndDate } from "@/lib/utils/academic-calendar";
import { calculateEndDate as calculateEndDateServer } from "@/lib/offday-utils";
import { CollapsibleBulkImport } from "./CollapsibleBulkImport";

type OffDayProp = { startDate: string; endDate: string };

type UserType = {
  id: string;
  name: string;
  email: string;
  loginId?: string | null;
  phoneNumber: string | null;
  role: string;
  branch: string;
  secondaryBranch: string | null;
  createdAt: string;
  activeProgram: string;
  programBatch: string | null;
  startDate: string | null;
  endDate: string | null;
  durationOption: string | null;
  batchSchedule: string | null;
  totalLeaves?: number;
  referralCode?: string | null;
  gender?: string | null;
  discoverySource?: string | null;
  birthPlace?: string | null;
  birthDate?: string | null;
  occupation?: string | null;
  address?: string | null;
  tshirtSize?: string | null;
  enrollmentStatus?: string | null;
};

// Shared endDate calculation logic (used by both Add and Edit forms)
function calculateEndDate(program: string, startDate: string, duration: string): Date | null {
  if (!startDate || !program) return null;
  const start = new Date(startDate);
  if (isNaN(start.getTime())) return null;

  switch (program) {
    case "Regular":
      return addDays(start, 25);
    case "Fullday":
    case "Asrama": {
      if (!duration) return null;
      switch (duration) {
        case "1_WEEK":   return addDays(start, 5);
        case "2_WEEKS":  return addDays(start, 12);
        case "3_WEEKS":  return addDays(start, 19);
        case "1_MONTH":  return addDays(start, 26);
        case "2_MONTHS": return addDays(start, 54);
        default: return null;
      }
    }
    case "English on Saturday":
      return addDays(start, 49);
    case "EFT":
    case "EFK":
      return addMonths(start, 6);
    case "Holiday Kids - Fullday":
    case "Holiday Kids - Camp":
    case "Holiday Teens - Fullday":
    case "Holiday Teens - Camp": {
      if (!duration) return addDays(start, 5);
      switch (duration) {
        case "1_WEEK":  return addDays(start, 5);
        case "2_WEEKS": return addDays(start, 12);
        case "3_WEEKS": return addDays(start, 19);
        case "4_WEEKS": return addDays(start, 26);
        default:        return addDays(start, 5);
      }
    }
    default:
      return null;
  }
}

export function UsersClientView({ 
  initialUsers,
  activeBranch = "KARTASURA",
  offDays = [],
}: { 
  initialUsers: UserType[];
  activeBranch?: string;
  offDays?: OffDayProp[];
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<string>("ALL");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserType | null>(null);
  const [isPending, startTransition] = useTransition();
  
  // === ADD FORM STATE ===
  const [newUserRole, setNewUserRole] = useState<string>("STUDENT");
  const [newUserBranch, setNewUserBranch] = useState<string>(activeBranch);
  const [newSecondaryBranch, setNewSecondaryBranch] = useState<string>("");
  const [formProgram, setFormProgram] = useState("");
  const [formStartDate, setFormStartDate] = useState("");
  const [formDuration, setFormDuration] = useState("");
  const [formBatch, setFormBatch] = useState("");
  const [formProgramBatch, setFormProgramBatch] = useState("");

  // === EDIT FORM STATE ===
  const [editProgram, setEditProgram] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [editDuration, setEditDuration] = useState("");
  const [editBatch, setEditBatch] = useState("");
  const [editProgramBatch, setEditProgramBatch] = useState("");
  const [editRole, setEditRole] = useState("");
  const [editBranch, setEditBranch] = useState("KARTASURA");
  const [editSecondaryBranch, setEditSecondaryBranch] = useState("");
  const [editTotalLeaves, setEditTotalLeaves] = useState(0);
  const [editReferralCode, setEditReferralCode] = useState("");

  // === RENEW / REPEAT ORDER STATE ===
  const [isRenewModalOpen, setIsRenewModalOpen] = useState(false);
  const [renewingUser, setRenewingUser] = useState<UserType | null>(null);
  const [renewProgram, setRenewProgram] = useState("");
  const [renewStartDate, setRenewStartDate] = useState("");
  const [renewDuration, setRenewDuration] = useState("");
  const [renewAmount, setRenewAmount] = useState<number | "">("");
  const [renewPaymentMethod, setRenewPaymentMethod] = useState("CASH");
  const [membershipPackage, setMembershipPackage] = useState("");
  const [renewReferralCode, setRenewReferralCode] = useState("");

  // Auto-calculate endDate for ADD form
  const calculatedEndDate = useMemo(() => {
    return calculateEndDate(formProgram, formStartDate, formDuration);
  }, [formProgram, formStartDate, formDuration]);

  // Auto-calculate endDate for EDIT form (uses server-grade calculation with OffDays + izin)
  const editCalculatedEndDate = useMemo(() => {
    if (!editStartDate || !editProgram) return null;
    const parsedOffDays = offDays.map(od => ({
      startDate: new Date(od.startDate),
      endDate: new Date(od.endDate),
    }));
    return calculateEndDateServer(
      new Date(editStartDate),
      editDuration || null,
      parsedOffDays,
      editProgram,
      editTotalLeaves
    );
  }, [editProgram, editStartDate, editDuration, editTotalLeaves, offDays]);

  // When editingUser changes, populate edit form state
  useEffect(() => {
    if (editingUser) {
      setEditRole(editingUser.role);
      setEditBranch(editingUser.branch || "KARTASURA");
      setEditSecondaryBranch(editingUser.secondaryBranch || "");
      setEditProgram(editingUser.activeProgram === "-" ? "" : editingUser.activeProgram);
      setEditStartDate(editingUser.startDate ? editingUser.startDate.split("T")[0] : "");
      setEditDuration(editingUser.durationOption || "");
      setEditBatch(editingUser.batchSchedule || "");
      setEditProgramBatch(editingUser.programBatch || "");
      setEditTotalLeaves(editingUser.totalLeaves || 0);
      setEditReferralCode(editingUser.referralCode || "");
    }
  }, [editingUser]);

  const handleEditSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.append("id", editingUser!.id);
    if (editReferralCode) {
      formData.append("referralCode", editReferralCode);
    }

    // Append calculated student fields
    if (editRole === "STUDENT") {
      // endDate dihitung oleh server (calculateEndDate di offday-utils)
      // Jangan kirim endDate dari client agar server selalu recalculate
      if (editDuration) formData.set("durationOption", editDuration);
      if (editBatch) formData.set("batchSchedule", editBatch);
      if (editProgramBatch) formData.set("programBatch", editProgramBatch);
      formData.set("totalLeaves", editTotalLeaves.toString());
    }
    
    startTransition(async () => {
      const res = await editUser(formData);
      if (res.error) {
        alert(res.error);
      } else {
        alert("User successfully updated!");
        setEditingUser(null);
      }
    });
  };

  const handleResetPassword = (id: string) => {
    if (window.confirm("Are you sure you want to reset this user's password to default ('kampunginggris123')?")) {
      startTransition(async () => {
        const res = await resetPassword(id);
        if (res.error) alert(res.error);
        else {
          alert("Password successfully reset to default.");
        }
      });
    }
  };

  const handleDeleteUser = (id: string, name: string) => {
    if (window.confirm(`CRITICAL: Are you absolutely sure you want to delete ${name}?\n\nThis will also delete their attendances and enrollments. This cannot be undone.`)) {
      startTransition(async () => {
        const res = await deleteUser(id);
        if (res.error) alert(res.error);
      });
    }
  };

  const resetAddForm = () => {
    setNewUserRole("STUDENT");
    setNewUserBranch(activeBranch);
    setNewSecondaryBranch("");
    setFormProgram("");
    setFormStartDate("");
    setFormDuration("");
    setFormBatch("");
    setFormProgramBatch("");
  };

  const handleAddSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    // Append calculated fields
    if (calculatedEndDate) {
      formData.set("endDate", calculatedEndDate.toISOString());
    }
    if (formDuration) formData.set("durationOption", formDuration);
    if (formBatch) formData.set("batchSchedule", formBatch);
    if (formProgramBatch) formData.set("programBatch", formProgramBatch);
    
    startTransition(async () => {
      const res = await createUser(formData);
      if (res.error) {
        alert(res.error);
      } else {
        alert("User successfully added!");
        setIsAddModalOpen(false);
        resetAddForm();
      }
    });
  };

  // Filter users based on tab and search query
  const filteredUsers = initialUsers.filter((user) => {
    const matchesTab = activeTab === "ALL" || user.role === activeTab;
    const searchLower = searchQuery.toLowerCase();
    const matchesSearch = 
      user.name.toLowerCase().includes(searchLower) || 
      user.email.toLowerCase().includes(searchLower) ||
      user.loginId?.toLowerCase().includes(searchLower) ||
      user.phoneNumber?.toLowerCase().includes(searchLower) ||
      user.activeProgram?.toLowerCase().includes(searchLower);
    return matchesTab && matchesSearch;
  });

  // State for export
  const [isExporting, setIsExporting] = useState(false);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [downloadProgramFilter, setDownloadProgramFilter] = useState("ALL");

  // Client-side Excel Export logic
  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      // Lazy load xlsx to avoid huge bundle payload initially
      const XLSX = await import("xlsx");

      // 1. Filter the users based on the modal selection
      const filteredForExport = filteredUsers.filter(user => {
        if (downloadProgramFilter === "ALL") return true;
        const userProgram = user.activeProgram || "";
        return userProgram.toLowerCase().includes(downloadProgramFilter.toLowerCase());
      });

      // 2. Map ALL data correctly
      const exportData = filteredForExport.map(user => {
        const formatDate = (dateValue: any) => {
          if (!dateValue) return "-";
          return new Date(dateValue).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
        };

        return {
          "Nama Lengkap": user.name || "-",
          "ID Login": user.loginId || "-",
          "Nomor HP": user.phoneNumber || "-",
          "Email": user.email || "-",
          "Gender": user.gender || "-",
          "Tempat Lahir": user.birthPlace || "-",
          "Tanggal Lahir": formatDate(user.birthDate),
          "Pekerjaan": user.occupation || "-",
          "Alamat": user.address || "-",
          "Cabang": user.branch || "-",
          "Cabang Sekunder": user.secondaryBranch || "-",
          "Asal Info": user.discoverySource || "-",
          "Kode Referral": user.referralCode || "-",
          
          // Enrollment Specific Data
          "Program": user.activeProgram !== "-" ? user.activeProgram : "-",
          "Durasi": user.durationOption || "-",
          "Sesi / Batch": user.batchSchedule || user.programBatch || "-",
          "Start Date": formatDate(user.startDate),
          "End Date": formatDate(user.endDate),
          "Ukuran Kaos": user.tshirtSize || "-",
          "Status": user.enrollmentStatus || "-"
        };
      });

      if (exportData.length === 0) {
        throw new Error("Tidak ada data untuk diekspor sesuai filter saat ini.");
      }

      const worksheet = XLSX.utils.json_to_sheet(exportData);

      // Sizing columns for anti-dempet
      worksheet["!cols"] = [
        { wch: 25 }, // Nama Lengkap
        { wch: 18 }, // Nomor HP
        { wch: 30 }, // Email
        { wch: 15 }, // Gender
        { wch: 20 }, // Tempat Lahir
        { wch: 15 }, // Tanggal Lahir
        { wch: 15 }, // Pekerjaan
        { wch: 30 }, // Alamat
        { wch: 15 }, // Cabang
        { wch: 20 }, // Cabang Sekunder
        { wch: 20 }, // Asal Info
        { wch: 15 }, // Kode Referral
        { wch: 25 }, // Program
        { wch: 15 }, // Durasi
        { wch: 20 }, // Sesi / Batch
        { wch: 15 }, // Start Date
        { wch: 15 }, // End Date
        { wch: 15 }, // Ukuran Kaos
        { wch: 15 }, // Status
      ];

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Data Siswa");
      XLSX.writeFile(workbook, "Data_Siswa_KampungInggris.xlsx");
      setIsDownloadModalOpen(false); // Close modal
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Gagal mengekspor data.");
    } finally {
      setIsExporting(false);
    }
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case "SUPER_ADMIN":
        return <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 border border-red-200 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide"><ShieldCheck className="w-3 h-3"/> Super Admin</span>;
      case "MANAGER":
        return <span className="inline-flex items-center gap-1 bg-purple-50 text-purple-700 border border-purple-200 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide"><ShieldCheck className="w-3 h-3"/> Manager</span>;
      case "CS":
        return <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide"><ShieldCheck className="w-3 h-3"/> CS</span>;
      case "MARKETING":
        return <span className="inline-flex items-center gap-1 bg-pink-50 text-pink-700 border border-pink-200 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide"><ShieldCheck className="w-3 h-3"/> Marketing</span>;
      case "CREATOR":
        return <span className="inline-flex items-center gap-1 bg-orange-50 text-orange-700 border border-orange-200 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide"><ShieldCheck className="w-3 h-3"/> Creator</span>;
      case "TUTOR":
        return <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide"><BookOpen className="w-3 h-3"/> Tutor</span>;
      case "HEAD_TUTOR":
        return <span className="inline-flex items-center gap-1 bg-cyan-50 text-cyan-700 border border-cyan-200 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide"><BookOpen className="w-3 h-3"/> Head Tutor</span>;
      default:
        return <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide"><GraduationCap className="w-3 h-3"/> Student</span>;
    }
  };

  // --- Shared Student Fields Renderer (used in both Add and Edit modals) ---
  const renderStudentFields = (
    mode: "add" | "edit",
    program: string,
    setProgram: (v: string) => void,
    startDate: string,
    setStartDate: (v: string) => void,
    duration: string,
    setDuration: (v: string) => void,
    batch: string,
    setBatch: (v: string) => void,
    programBatch: string,
    setProgramBatch: (v: string) => void,
    endDate: Date | null,
    totalLeaves?: number,
    setTotalLeaves?: (v: number) => void
  ) => {
    // Determine Max Leaves based on activeProgram & duration
    let maxLeaves = 0;
    if (program === "Regular") {
      maxLeaves = 5;
    } else if (program === "Fullday" || program === "Asrama") {
      if (duration === "1_WEEK") maxLeaves = 1;
      else if (duration === "2_WEEKS") maxLeaves = 2;
      else if (duration === "3_WEEKS") maxLeaves = 3;
      else if (duration === "1_MONTH") maxLeaves = 5;
      else maxLeaves = 10; // Fallback
    } else {
      maxLeaves = 5;
    }

    return (
    <>
      {/* Divider */}
      <div className="flex items-center gap-3 pt-1">
        <div className="h-px flex-1 bg-slate-200" />
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Program Details</span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      {/* Active Program */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Active Program</label>
        <select
          name="activeProgram"
          value={program}
          onChange={(e) => { setProgram(e.target.value); setDuration(""); setBatch(""); setProgramBatch(""); }}
          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
        >
          <option value="">Select program...</option>
          <option value="Regular">Regular (1 Bulan)</option>
          <option value="Fullday">Fullday</option>
          <option value="Asrama">Asrama</option>
          <option value="English on Saturday">English on Saturday (8 Minggu)</option>
          <option value="EFK">EFK (6 Bulan)</option>
          <option value="EFT">EFT (6 Bulan)</option>
          <option value="Private">Private</option>
          <option value="Holiday Kids - Fullday">Holiday Kids - Fullday</option>
          <option value="Holiday Kids - Camp">Holiday Kids - Camp</option>
          <option value="Holiday Teens - Fullday">Holiday Teens - Fullday</option>
          <option value="Holiday Teens - Camp">Holiday Teens - Camp</option>
          <option value="TOEFL">TOEFL</option>
        </select>
      </div>

      {/* Start Date */}
      {program && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Start Date</label>
          <input
            type="date"
            name="startDate"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-slate-900"
          />
        </div>
      )}

      {/* Session/Jam — Regular only */}
      {program === "Regular" && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Session / Jam</label>
          <select
            value={programBatch}
            onChange={(e) => setProgramBatch(e.target.value)}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
          >
            <option value="">Select session...</option>
            {CLASS_TIME_SLOTS.map((time) => (
              <option key={time} value={time}>{time}</option>
            ))}
          </select>
        </div>
      )}

      {/* Duration — Fullday/Asrama/Holiday */}
      {(program === "Fullday" || program === "Asrama" || program?.includes("Holiday")) && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Duration</label>
          <select
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
          >
            <option value="">Select duration...</option>
            <option value="1_WEEK">1 Week (1 Batch)</option>
            <option value="2_WEEKS">2 Weeks (2 Batches)</option>
            <option value="3_WEEKS">3 Weeks (3 Batches)</option>
            {program?.includes("Holiday") ? (
              <option value="4_WEEKS">4 Weeks (4 Batches)</option>
            ) : (
              <>
                <option value="1_MONTH">1 Month</option>
                <option value="2_MONTHS">2 Months</option>
              </>
            )}
          </select>
        </div>
      )}

      {/* Holiday Period & Batch Selector */}
      {program?.includes("Holiday") && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">
            Periode & Gelombang (Holiday Batch)
          </label>
          <select
            value={programBatch}
            onChange={(e) => {
              const val = e.target.value;
              setProgramBatch(val);
              const batchStartMap: Record<string, string> = {
                "Periode Juni-Juli: Batch 1 (15 Juni - 20 Juni 2026)": "2026-06-15",
                "Periode Juni-Juli: Batch 2 (22 Juni - 27 Juni 2026)": "2026-06-22",
                "Periode Juni-Juli: Batch 3 (29 Juni - 4 Juli 2026)": "2026-06-29",
                "Periode Juni-Juli: Batch 4 (6 Juli - 11 Juli 2026)": "2026-07-06",
                "Periode Des-Jan: Batch 1 (21 Desember - 26 Desember 2026)": "2026-12-21",
                "Periode Des-Jan: Batch 2 (28 Desember 2026 - 2 Januari 2027)": "2026-12-28",
              };
              if (batchStartMap[val]) {
                setStartDate(batchStartMap[val]);
              }
            }}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
          >
            <option value="">-- Pilih Periode & Batch --</option>
            <optgroup label="Periode Juni–Juli 2026 (4 Minggu / 4 Batch)">
              <option value="Periode Juni-Juli: Batch 1 (15 Juni - 20 Juni 2026)">
                Batch 1 — Juni–Juli (15 Juni – 20 Juni 2026)
              </option>
              <option value="Periode Juni-Juli: Batch 2 (22 Juni - 27 Juni 2026)">
                Batch 2 — Juni–Juli (22 Juni – 27 Juni 2026)
              </option>
              <option value="Periode Juni-Juli: Batch 3 (29 Juni - 4 Juli 2026)">
                Batch 3 — Juni–Juli (29 Juni – 4 Juli 2026)
              </option>
              <option value="Periode Juni-Juli: Batch 4 (6 Juli - 11 Juli 2026)">
                Batch 4 — Juni–Juli (6 Juli – 11 Juli 2026)
              </option>
            </optgroup>
            <optgroup label="Periode Desember–Januari 2026/2027 (2 Minggu / 2 Batch)">
              <option value="Periode Des-Jan: Batch 1 (21 Desember - 26 Desember 2026)">
                Batch 1 — Desember (21 Desember – 26 Desember 2026)
              </option>
              <option value="Periode Des-Jan: Batch 2 (28 Desember 2026 - 2 Januari 2027)">
                Batch 2 — Desember–Januari (28 Desember 2026 – 2 Januari 2027)
              </option>
            </optgroup>
          </select>
        </div>
      )}

      {/* Batch Schedule — EFK/EFT only */}
      {(program?.includes("EFK") || program?.includes("EFT")) && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Batch Schedule</label>
          <select
            value={batch}
            onChange={(e) => setBatch(e.target.value)}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
          >
            <option value="">Select batch...</option>
            <option value="Senin-Rabu">Senin - Rabu</option>
            <option value="Selasa-Kamis">Selasa - Kamis</option>
            <option value="Jumat-Sabtu">Jumat - Sabtu</option>
          </select>
        </div>
      )}

      {/* Total Leaves — Edit Mode Only */}
      {mode === "edit" && setTotalLeaves && (
        <div className="flex flex-col gap-1.5">
          <label className="flex items-center justify-between text-xs font-bold text-slate-600 uppercase tracking-widest">
            <span>Jumlah Izin (Total Leaves)</span>
            {maxLeaves > 0 && <span className="text-indigo-500 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">Max: {maxLeaves}</span>}
          </label>
          <input
            type="number"
            name="totalLeaves"
            min="0"
            max={maxLeaves > 0 ? maxLeaves : undefined}
            value={totalLeaves || 0}
            onChange={(e) => {
              const val = Math.max(0, parseInt(e.target.value) || 0);
              const finalVal = maxLeaves > 0 ? Math.min(val, maxLeaves) : val;
              setTotalLeaves(finalVal);
            }}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-slate-900"
          />
          <p className="text-[10px] font-medium text-slate-500">Izin akan memperpanjang masa aktif belajar.</p>
        </div>
      )}

      {/* Estimated End Date Preview — Live Calculation */}
      {mode === "edit" && endDate && (
        <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 flex items-center gap-3">
          <div className="p-2 bg-blue-100 rounded-lg">
            <GraduationCap className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-blue-600 uppercase tracking-widest">Estimasi Tanggal Lulus (Live)</p>
            <p className="text-sm font-bold text-blue-900 mt-0.5">
              {format(endDate, "EEEE, dd MMMM yyyy")}
            </p>
            {totalLeaves && totalLeaves > 0 ? (
              <p className="text-[10px] text-blue-500 mt-0.5">Sudah termasuk kompensasi {totalLeaves} hari izin + tanggal merah</p>
            ) : (
              <p className="text-[10px] text-blue-500 mt-0.5">Sudah memperhitungkan tanggal merah</p>
            )}
          </div>
        </div>
      )}

      {mode === "add" && endDate && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3">
          <div className="p-2 bg-emerald-100 rounded-lg">
            <GraduationCap className="w-4 h-4 text-emerald-600" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest">Estimated End Date</p>
            <p className="text-sm font-bold text-emerald-900 mt-0.5">
              {format(endDate, "EEEE, dd MMMM yyyy")}
            </p>
          </div>
        </div>
      )}
    </>
  )};

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto w-full pb-12">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm w-full">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-indigo-500" /> User Management
          </h1>
          <p className="mt-1 text-sm font-medium text-slate-500">
            Manage all students, tutors, and administrators.
          </p>
        </div>
        
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button 
            onClick={() => setIsDownloadModalOpen(true)}
            disabled={isExporting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 hover:text-slate-900 transition-all shadow-sm disabled:opacity-50"
          >
            {isExporting ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-slate-400 border-t-slate-700 rounded-full animate-spin" />
                Mengekspor...
              </span>
            ) : (
              <>
                <Download className="w-4 h-4" />
                Download Data
              </>
            )}
          </button>
          <button 
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-all shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Add New User
          </button>
        </div>
      </div>

      <CollapsibleBulkImport />

      {/* Main Content Area */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col w-full text-left overflow-x-auto">
        
        {/* Toolbar (Tabs & Search) */}
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50">
          
          {/* Tabs */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg flex-wrap">
            {(["ALL", "STUDENT", "TUTOR", "HEAD_TUTOR", "CS", "MANAGER", "SUPER_ADMIN"] as const).map((tab) => {
              const labels: Record<string, string> = {
                ALL: "All",
                STUDENT: "Students",
                TUTOR: "Tutors",
                HEAD_TUTOR: "Head Tutor",
                CS: "CS",
                MANAGER: "Managers",
                SUPER_ADMIN: "Admins",
              };
              return (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${
                    activeTab === tab 
                      ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200/50" 
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {labels[tab] || tab}
                </button>
              );
            })}
          </div>

          {/* Search Bar */}
          <div className="relative w-full md:w-72 mt-2 md:mt-0">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-slate-400" />
            </div>
            <input
              type="text"
              placeholder="Cari nama, ID Login, WA, atau email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="block w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all placeholder:text-slate-400 font-medium text-slate-900 shadow-sm"
            />
          </div>
        </div>

        {/* Data Table */}
        <div className="w-full">
          <table className="w-full text-left border-collapse whitespace-nowrap">
            <thead>
              <tr className="bg-white border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="px-6 py-4">User Details</th>
                <th className="px-6 py-4">Phone Number</th>
                <th className="px-6 py-4">Program</th>
                <th className="px-6 py-4">Sesi / Batch</th>
                <th className="px-6 py-4">Start Date</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-slate-500 font-medium bg-slate-50/30">
                    No users found matching your criteria.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/50 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-sm shrink-0">
                          {user.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex flex-col">
                          <span className="text-sm font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">{user.name}</span>
                          <span className="text-xs font-medium text-slate-500">{user.email}</span>
                          {user.loginId && (
                            <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-bold w-fit">
                              ID Login: {user.loginId}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm font-medium text-slate-600">
                      {user.phoneNumber || "-"}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500">
                      <div className="max-w-[200px] truncate" title={user.activeProgram}>
                        {user.activeProgram}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm font-medium text-slate-600">
                      {user.programBatch || user.batchSchedule || "-"}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500 font-medium">
                      {user.startDate
                        ? new Date(user.startDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
                        : '-'}
                    </td>
                    <td className="px-6 py-4 text-sm font-medium text-slate-600">
                      {user.role === "STUDENT" ? (
                        <div className="flex flex-col gap-1">
                          {(() => {
                            const today = new Date();
                            today.setHours(0, 0, 0, 0);

                            if (!user.startDate) return <span className="px-2 py-1 bg-slate-100 text-slate-600 rounded text-[10px] font-bold w-fit">Pending</span>;

                            if (!user.endDate) return <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded text-[10px] font-bold w-fit">Active</span>;

                            // endDate dari server sudah mencakup kalkulasi OffDay + Izin
                            const effectiveEnd = new Date(user.endDate);
                            effectiveEnd.setHours(0, 0, 0, 0);

                            if (today > effectiveEnd) {
                              return <span className="px-2 py-1 bg-red-100 text-red-700 rounded text-[10px] font-bold w-fit uppercase border border-red-200">Expired</span>;
                            } else {
                              return <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded text-[10px] font-bold w-fit uppercase border border-emerald-200">Active</span>;
                            }
                          })()}
                        </div>
                      ) : (
                        <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded text-[10px] font-bold w-fit">Active</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {user.role === "STUDENT" && (
                          <Link 
                            href={`/admin/users/${user.id}`}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Profil</span>
                          </Link>
                        )}
                        <ActionDropdown
                          disabled={isPending}
                          trigger={isPending ? <Loader2 className="w-4 h-4 animate-spin text-indigo-500" /> : <MoreVertical className="w-4 h-4" />}
                          items={[
                            {
                              label: "Edit User",
                              icon: <Pencil />,
                              onClick: () => { setEditingUser(user); }
                            },
                            {
                              label: "Reset Password",
                              icon: <Key />,
                              onClick: () => handleResetPassword(user.id)
                            },
                            {
                              label: "Delete User",
                              icon: <Trash2 />,
                              onClick: () => handleDeleteUser(user.id, user.name),
                              danger: true
                            }
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        
        {/* Footer info */}
        <div className="bg-slate-50/80 p-4 border-t border-slate-200 text-xs font-medium text-slate-500 text-center sm:text-left">
          Showing {filteredUsers.length} of {initialUsers.length} total users
        </div>
      </div>

      {/* ===== ADD USER MODAL ===== */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between p-5 border-b border-slate-100 bg-slate-50/50">
              <h2 className="text-lg font-bold text-slate-900">Add New User</h2>
              <button 
                type="button"
                onClick={() => { setIsAddModalOpen(false); resetAddForm(); }}
                className="p-1 text-slate-400 hover:text-slate-700 bg-white hover:bg-slate-100 rounded-lg transition-colors border border-slate-200 shadow-sm"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddSubmit} className="flex flex-col">
              <div className="p-6 flex flex-col gap-4 text-left max-h-[65vh] overflow-y-auto">
                {/* Basic Fields */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Full Name</label>
                  <input type="text" name="name" required placeholder="e.g. John Doe" className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-slate-900" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Email Address</label>
                    <input type="email" name="email" required placeholder="e.g. john@test.com" className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-slate-900" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Phone Number</label>
                    <input type="text" name="phoneNumber" required placeholder="e.g. 08123456789" className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-slate-900" />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Role</label>
                  <select 
                    name="role" 
                    required 
                    value={newUserRole}
                    onChange={(e) => { setNewUserRole(e.target.value); setFormProgram(""); setFormStartDate(""); setFormDuration(""); setFormBatch(""); }}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
                  >
                    <option value="STUDENT">Student</option>
                    <option value="TUTOR">Tutor</option>
                    <option value="HEAD_TUTOR">Head Tutor</option>
                    <option value="CS">CS (Customer Service)</option>
                    <option value="MANAGER">Manager (SPV)</option>
                    <option value="MARKETING">Marketing</option>
                    <option value="CREATOR">Creator</option>
                    <option value="SUPER_ADMIN">Super Admin (Owner)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Cabang</label>
                  <select 
                    name="branch" 
                    required 
                    value={newUserBranch}
                    onChange={(e) => setNewUserBranch(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
                  >
                    <option value="KARTASURA">Kartasura</option>
                    <option value="CABANG_2">Serengan</option>
                    <option value="CABANG_3">Cabang 3</option>
                  </select>
                </div>
                {/* Secondary Branch (Paspor Ganda) - Only for Tutors */}
                {(newUserRole === "TUTOR" || newUserRole === "HEAD_TUTOR") && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Cabang Kedua (Opsional)</label>
                  <select 
                    name="secondaryBranch" 
                    value={newSecondaryBranch}
                    onChange={(e) => setNewSecondaryBranch(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
                  >
                    <option value="">Tidak Ada</option>
                    <option value="KARTASURA">Kartasura</option>
                    <option value="CABANG_2">Serengan</option>
                    <option value="CABANG_3">Cabang 3</option>
                  </select>
                </div>
                )}
                
                {/* Student-only fields */}
                {newUserRole === "STUDENT" && renderStudentFields(
                  "add", formProgram, setFormProgram, formStartDate, setFormStartDate,
                  formDuration, setFormDuration, formBatch, setFormBatch,
                  formProgramBatch, setFormProgramBatch, calculatedEndDate
                )}
              </div>
              <div className="p-5 border-t border-slate-100 gap-3 flex justify-end bg-slate-50/50">
                <button 
                  type="button"
                  onClick={() => { setIsAddModalOpen(false); resetAddForm(); }}
                  disabled={isPending}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-colors disabled:opacity-50"
                >
                  {isPending ? <><Loader2 className="w-4 h-4 animate-spin"/> Saving...</> : "Save User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===== EDIT USER MODAL ===== */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between p-5 border-b border-slate-100 bg-slate-50/50">
              <h2 className="text-lg font-bold text-slate-900">Edit User</h2>
              <button 
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-400 hover:text-slate-700 bg-white hover:bg-slate-100 rounded-lg transition-colors border border-slate-200 shadow-sm"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="flex flex-col">
              <div className="p-6 flex flex-col gap-4 text-left max-h-[65vh] overflow-y-auto">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Full Name</label>
                  <input type="text" name="name" defaultValue={editingUser.name} required placeholder="e.g. John Doe" className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-slate-900" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Email Address</label>
                    <input type="email" name="email" defaultValue={editingUser.email} required placeholder="e.g. john@example.com" className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-slate-900" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Phone Number</label>
                    <input type="text" name="phoneNumber" defaultValue={editingUser.phoneNumber || ""} required placeholder="e.g. 08123456789" className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none text-slate-900" />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Role</label>
                  <select 
                    name="role" 
                    value={editRole}
                    onChange={(e) => { setEditRole(e.target.value); if (e.target.value !== "STUDENT") { setEditProgram(""); setEditStartDate(""); setEditDuration(""); setEditBatch(""); setEditProgramBatch(""); } }}
                    required 
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
                  >
                    <option value="STUDENT">Student</option>
                    <option value="TUTOR">Tutor</option>
                    <option value="HEAD_TUTOR">Head Tutor</option>
                    <option value="CS">CS (Customer Service)</option>
                    <option value="MANAGER">Manager (SPV)</option>
                    <option value="MARKETING">Marketing</option>
                    <option value="CREATOR">Creator</option>
                    <option value="SUPER_ADMIN">Super Admin (Owner)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Kode Referral Khusus</label>
                  <input
                    type="text"
                    placeholder="Kosongkan jika tidak ada"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700 uppercase"
                    value={editReferralCode}
                    onChange={(e) => setEditReferralCode(e.target.value.toUpperCase())}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Cabang</label>
                  <select 
                    name="branch" 
                    required 
                    value={editBranch}
                    onChange={(e) => setEditBranch(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
                  >
                    <option value="KARTASURA">Kartasura</option>
                    <option value="CABANG_2">Serengan</option>
                    <option value="CABANG_3">Cabang 3</option>
                  </select>
                </div>
                {/* Secondary Branch (Paspor Ganda) - Only for Tutors */}
                {(editRole === "TUTOR" || editRole === "HEAD_TUTOR") && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">Cabang Kedua (Opsional)</label>
                  <select 
                    name="secondaryBranch" 
                    value={editSecondaryBranch}
                    onChange={(e) => setEditSecondaryBranch(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none font-medium text-slate-700"
                  >
                    <option value="">Tidak Ada</option>
                    <option value="KARTASURA">Kartasura</option>
                    <option value="CABANG_2">Serengan</option>
                    <option value="CABANG_3">Cabang 3</option>
                  </select>
                </div>
                )}

                {/* Student-only fields — pre-filled from existing data */}
                {editRole === "STUDENT" && renderStudentFields(
                  "edit", editProgram, setEditProgram, editStartDate, setEditStartDate,
                  editDuration, setEditDuration, editBatch, setEditBatch,
                  editProgramBatch, setEditProgramBatch, editCalculatedEndDate,
                  editTotalLeaves, setEditTotalLeaves
                )}
                {/* Hidden field so server doesn't recalculate endDate and cause UTC inconsistencies */}
                {editRole === "STUDENT" && editCalculatedEndDate && (
                  <input type="hidden" name="clientCalculatedEndDate" value={editCalculatedEndDate.toISOString()} />
                )}
              </div>
              <div className="p-5 border-t border-slate-100 gap-3 flex justify-end bg-slate-50/50">
                <button 
                  type="button"
                  onClick={() => setEditingUser(null)}
                  disabled={isPending}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-colors disabled:opacity-50"
                >
                  {isPending ? <><Loader2 className="w-4 h-4 animate-spin"/> Saving...</> : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Download Modal */}
      {isDownloadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm px-4">
          <div className="bg-white p-6 rounded-2xl shadow-xl w-full max-w-md border border-slate-200">
            <div className="flex justify-between items-center mb-5">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Download className="w-5 h-5 text-indigo-500" />
                Download Data Siswa
              </h2>
              <button onClick={() => setIsDownloadModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="mb-6">
              <label className="block text-sm font-semibold text-slate-700 mb-2">Filter Program</label>
              <select 
                className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                value={downloadProgramFilter}
                onChange={(e) => setDownloadProgramFilter(e.target.value)}
              >
                <option value="ALL">Semua Program (Yang tampil di tabel)</option>
                <option value="Fullday">Fullday</option>
                <option value="Holiday">Holiday Program</option>
                <option value="Conversation">Conversation</option>
                <option value="English for Kids">English for Kids</option>
                <option value="Regular">Regular</option>
                <option value="Asrama">Asrama</option>
              </select>
              <p className="text-xs text-slate-500 mt-2">
                Data yang didownload akan mengikuti pencarian dan tab filter yang sedang aktif, lalu disaring lagi berdasarkan program ini.
              </p>
            </div>
            
            <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
              <button 
                onClick={() => setIsDownloadModalOpen(false)} 
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Batal
              </button>
              <button 
                onClick={handleExportExcel} 
                disabled={isExporting}
                className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                {isExporting ? <><Loader2 className="w-4 h-4 animate-spin"/> Mengekspor...</> : "Download Excel"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
