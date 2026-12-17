"use client";

import { useState, useTransition } from "react";
import { createInvoice, approvePayment, settlePaymentOnSite } from "../../../../lib/actions/invoice-actions";
import { calculateFinalPrice, getProgramDurationConfig, REGISTRATION_FEE } from "@/lib/utils/pricing";
import { ExternalLink, CheckCircle, Plus, Copy, X, Banknote, Link, Printer } from "lucide-react";

type Invoice = {
  id: string;
  invoiceNumber: string;
  userId?: string | null;
  programName: string;
  programType?: string | null;
  durationOption?: string | null;
  manualDiscount?: number;
  amountDue: number;
  totalAmount?: number;
  paidAmount?: number;
  status: string;
  paymentProof: string | null;
  paymentMethod?: string | null;
  studentData?: any;
  cashflows?: { id: string }[];
  user?: {
    id: string;
    name: string;
    loginId: string;
  } | null;
};

type ExistingStudentOption = {
  id: string;
  name: string;
  loginId: string;
};

type Lead = {
  id: string;
  name: string;
  status: string;
  existingStudents?: ExistingStudentOption[];
  invoices: Invoice[];
};

const PROGRAMS = [
  "Regular",
  "Fullday",
  "Asrama",
  "English on Saturday",
  "Kelas Private",
  "TOEFL Prep",
  "EFK",
  "EFT",
  "Holiday Kids - Fullday",
  "Holiday Kids - Camp",
  "Holiday Teens - Fullday",
  "Holiday Teens - Camp",
];

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PAID: { label: "✅ LUNAS", cls: "bg-emerald-100 text-emerald-700" },
  DP_PAID: { label: "💰 DP Lunas", cls: "bg-teal-100 text-teal-700" },
  WAITING_CONFIRMATION: { label: "⏳ Menunggu Verifikasi", cls: "bg-amber-100 text-amber-700" },
  CANCELLED: { label: "❌ Batal", cls: "bg-red-100 text-red-600" },
  PENDING: { label: "🕐 PENDING", cls: "bg-slate-100 text-slate-600" },
};

export function LeadInvoiceActions({ lead }: { lead: Lead }) {
  const [isPending, startTransition] = useTransition();

  // Modal: generate link
  const existingStudents = lead.existingStudents || [];
  const hasExistingStudents = existingStudents.length > 0;

  const [showModal, setShowModal] = useState(false);
  const [registrationMode, setRegistrationMode] = useState<"NEW_STUDENT" | "REPEAT_ORDER">("NEW_STUDENT");
  const [targetUserId, setTargetUserId] = useState<string>(existingStudents[0]?.id || "");
  const [paymentType, setPaymentType] = useState<"DP" | "FULL">("DP");
  const [paymentChannel, setPaymentChannel] = useState<"TRANSFER" | "CASH">("TRANSFER");
  const [programName, setProgramName] = useState(PROGRAMS[0]);
  const [duration, setDuration] = useState("");
  const [manualDiscountInput, setManualDiscountInput] = useState("");
  const [dpAmount, setDpAmount] = useState("");

  // Dynamic duration & live calculation preview
  const durationConfig = getProgramDurationConfig(programName);
  const effectiveDuration = durationConfig.hasMultipleDurations
    ? duration
    : durationConfig.fixedDurationValue || "";
  const isRepeatOrder = hasExistingStudents && registrationMode === "REPEAT_ORDER";
  const canCalculatePrice = !durationConfig.hasMultipleDurations || Boolean(duration);
  const normalPrice = canCalculatePrice
    ? calculateFinalPrice({
        programName,
        duration: effectiveDuration,
        isRepeatOrder,
      }).totalAmount
    : 0;

  const parsedDiscount =
    manualDiscountInput.trim() === ""
      ? 0
      : Math.round(Number(manualDiscountInput));
  const isDiscountNegative = !Number.isFinite(parsedDiscount) || parsedDiscount < 0;
  const isDiscountTooHigh = canCalculatePrice && normalPrice > 0 && parsedDiscount > normalPrice;
  const safeDiscount = !isDiscountNegative && !isDiscountTooHigh ? parsedDiscount : 0;
  const netTotal = Math.max(0, normalPrice - safeDiscount);

  const parsedDpPreview =
    paymentType === "DP" && dpAmount.trim() !== ""
      ? Math.round(Number(dpAmount))
      : 0;
  const isDpExceedsNet =
    paymentType === "DP" &&
    canCalculatePrice &&
    dpAmount.trim() !== "" &&
    Number.isFinite(parsedDpPreview) &&
    parsedDpPreview > netTotal;
  const remainingDuePreview =
    paymentType === "DP" ? Math.max(0, netTotal - (Number.isFinite(parsedDpPreview) ? parsedDpPreview : 0)) : 0;

  const formatRp = (val: number) => `Rp ${Math.max(0, Math.round(val)).toLocaleString("id-ID")}`;

  // After creation
  const [newInvoiceUrl, setNewInvoiceUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Approval / Review Modal
  const [verifyModalInv, setVerifyModalInv] = useState<Invoice | null>(null);
  const [isCashConfirmed, setIsCashConfirmed] = useState(false);
  const [approveMsg, setApproveMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Allow CS to create multiple invoices per Lead (e.g., 1 Parent WA -> 3 Holiday Siblings)
  const canCreateInvoice = ["NEGOTIATION", "CLOSED_WON"].includes(lead.status);
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!programName) {
      setError("Pilih program.");
      return;
    }
    if (isRepeatOrder && !targetUserId) {
      setError("Pilih akun siswa lama untuk Repeat Order.");
      return;
    }
    if (durationConfig.hasMultipleDurations && !duration) {
      setError("Pilih durasi program.");
      return;
    }
    if (normalPrice <= 0) {
      setError("Harga program tidak valid.");
      return;
    }
    if (isDiscountNegative) {
      setError("Potongan harga tidak boleh bernilai negatif.");
      return;
    }
    if (isDiscountTooHigh) {
      setError(`Potongan harga tidak boleh melebihi harga normal (${formatRp(normalPrice)}).`);
      return;
    }

    let parsedDp = 0;
    if (paymentType === "DP") {
      parsedDp = Math.round(Number(dpAmount));
      if (!Number.isFinite(parsedDp) || parsedDp <= 0) {
        setError("Isi nominal DP dengan benar.");
        return;
      }
      if (parsedDp > netTotal) {
        setError(`Nominal DP tidak boleh melebihi total tagihan (${formatRp(netTotal)}).`);
        return;
      }
    }

    setError(null);

    startTransition(async () => {
      const res = await createInvoice(
        lead.id,
        programName,
        effectiveDuration,
        paymentType,
        parsedDp,
        paymentChannel,
        safeDiscount,
        {
          isRepeatOrder,
          targetUserId: isRepeatOrder ? targetUserId : null,
        }
      );
      if (res.error) {
        setError(res.error);
      } else if (res.invoiceNumber) {
        setNewInvoiceUrl(`${baseUrl}/pay/${res.invoiceNumber}`);
        setShowModal(false);
        setDpAmount("");
        setManualDiscountInput("");
        setDuration("");
        setRegistrationMode("NEW_STUDENT");
      }
    });
  };

  const handleApprove = (invoiceId: string, paymentMethod: string) => {
    startTransition(async () => {
      const res = await approvePayment(invoiceId, paymentMethod);
      if (res.error) setError(res.error);
      else if (res.message) {
        setVerifyModalInv(null);
        setIsCashConfirmed(false);
      }
    });
  };

  const handleShowPortalAccess = (inv: Invoice) => {
    const studentData = (inv.studentData as any) || {};
    const studentName = studentData.name || inv.user?.name || lead.name || "Siswa";
    const loginId = inv.user?.loginId || studentData.createdLoginId || studentData.email || "-";
    const rawWa = String(studentData.whatsapp || "").replace(/\D/g, "") || studentData.whatsapp || "-";
    const loginUrl = `${window.location.origin}/login`;

    const msg =
      `Halo ${studentName}! 🎉 Pembayaran untuk program *"${inv.programName}"* sudah terkonfirmasi.\n\n` +
      `Berikut akun login portal siswa Anda:\n` +
      `🔗 *Portal*: ${loginUrl}\n` +
      `🆔 *ID Login*: ${loginId}\n` +
      `🔑 *Password*: ${rawWa}\n\n` +
      `Mohon segera login dan ganti password Anda. Selamat belajar! 🙌`;

    setApproveMsg(msg);
  };

  // Cash settlement — admin physically received cash. No prompt needed.
  const handleSettleCash = (invoiceId: string) => {
    if (!confirm("Konfirmasi: Admin telah menerima pembayaran TUNAI (Cash) dari siswa?")) return;
    startTransition(async () => {
      const res = await settlePaymentOnSite(invoiceId, "CASH");
      if (res.error) setError(res.error);
    });
  };

  // Transfer settlement — admin confirms they received the transfer directly on-site.
  const handleSettleTransfer = (invoiceId: string) => {
    if (!confirm("Konfirmasi: Admin telah menerima pembayaran TRANSFER dari siswa?")) return;
    startTransition(async () => {
      const res = await settlePaymentOnSite(invoiceId, "TRANSFER");
      if (res.error) setError(res.error);
    });
  };

  return (
    <div className="flex flex-col gap-2 mt-1">
      {error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
          {error}
        </p>
      )}

      {/* Generated link banner */}
      {newInvoiceUrl && (
        <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2">
          <a
            href={newInvoiceUrl}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-indigo-700 font-medium truncate flex-1"
          >
            <ExternalLink className="inline w-3 h-3 mr-1" />
            {newInvoiceUrl}
          </a>
          <button
            onClick={() => handleCopy(newInvoiceUrl)}
            className="shrink-0 text-indigo-600 hover:text-indigo-800 font-xs"
            title="Copy link"
          >
            {copied ? (
              <span className="text-xs text-emerald-600 font-semibold">✓</span>
            ) : (
              <Copy className="w-4 h-4" />
            )}
          </button>
        </div>
      )}

      {/* Existing invoices list */}
      {lead.invoices.map((inv) => {
        const badge = STATUS_BADGE[inv.status] ?? STATUS_BADGE.PENDING;
        const childName = inv.studentData?.name || inv.user?.name || null;
        const childLoginId = inv.user?.loginId || inv.studentData?.createdLoginId || null;

        return (
          <div key={inv.id} className="flex flex-col gap-1.5 p-2 bg-slate-50/50 rounded-xl border border-slate-100">
            <div className="flex items-center gap-2 text-xs">
              <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${badge.cls}`}>
                {badge.label}
              </span>
              <span className="text-slate-500 font-mono flex-1 truncate">{inv.invoiceNumber}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleCopy(`${baseUrl}/pay/${inv.invoiceNumber}`);
                }}
                className="text-slate-400 hover:text-indigo-600 transition-colors shrink-0"
                title="Copy link"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              {(inv.status === "PAID" || inv.status === "DP_PAID") && (
                <a
                  href={`/invoice/print/${inv.id}`}
                  target="_blank"
                  className="text-slate-400 hover:text-emerald-600 transition-colors shrink-0"
                  title="Cetak Kuitansi"
                >
                  <Printer className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            {/* Child name, program & loginId subtitle for clear multi-sibling identification */}
            <div className="flex flex-wrap items-center gap-1.5 pl-1 text-[11px] text-slate-600">
              {childName && (
                <span className="font-bold text-slate-800">{childName}</span>
              )}
              {childName && <span className="text-slate-300">•</span>}
              <span className="text-slate-500 truncate max-w-[200px]">{inv.programName}</span>
              {childLoginId && (
                <span className="font-mono text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded">
                  ID: {childLoginId}
                </span>
              )}
            </div>

            {/* Per-invoice Verify Payment button (supports multiple pending sibling invoices) */}
            {inv.status === "WAITING_CONFIRMATION" && (
              <div className="flex pl-1 mt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsCashConfirmed(false);
                    setVerifyModalInv(inv);
                  }}
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-lg transition-colors disabled:opacity-50"
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  Verifikasi {childName ? `(${childName})` : "Pembayaran"}
                </button>
              </div>
            )}

            {/* If DP_PAID, show pelunasan + portal access actions */}
            {inv.status === "DP_PAID" && (
              <div className="flex flex-wrap gap-2 pl-1 mt-1">
                {/* 💵 CASH: Admin received cash directly — hardwired to CASH */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleSettleCash(inv.id);
                  }}
                  disabled={isPending}
                  className="flex items-center gap-1 px-2 py-1 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-700 rounded-md text-[10px] font-semibold transition-colors disabled:opacity-50"
                  title="Pelunasan Tunai (Cash On-Site)"
                >
                  <Banknote className="w-3 h-3" />
                  Lunas Cash
                </button>

                {/* 🏦 TRANSFER On-Site: Admin confirms they received a transfer directly — hardwired to TRANSFER */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleSettleTransfer(inv.id);
                  }}
                  disabled={isPending}
                  className="flex items-center gap-1 px-2 py-1 bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-700 rounded-md text-[10px] font-semibold transition-colors disabled:opacity-50"
                  title="Pelunasan Transfer (Admin konfirmasi langsung)"
                >
                  <Link className="w-3 h-3" />
                  Lunas Transfer
                </button>

                {/* 📋 Link Pelunasan: Sends student the form to upload their own transfer proof */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const url = `${window.location.origin}/pay/pelunasan/${inv.invoiceNumber}`;
                    navigator.clipboard.writeText(url);
                    alert("Link Pelunasan berhasil disalin!");
                  }}
                  className="flex items-center gap-1 px-2 py-1 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-600 rounded-md text-[10px] font-semibold transition-colors"
                  title="Copy link form pelunasan untuk ditransfer (siswa upload sendiri)"
                >
                  <Copy className="w-3 h-3 text-indigo-500" />
                  Link Pelunasan
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleShowPortalAccess(inv);
                  }}
                  className="flex items-center gap-1 px-2 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded-md text-[10px] font-bold transition-colors"
                >
                  <Link className="w-3 h-3" />
                  Akses Portal
                </button>
              </div>
            )}

            {/* If PAID (Lunas), show button to send portal access manually */}
            {inv.status === "PAID" && (
              <div className="flex pl-1 mt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleShowPortalAccess(inv);
                  }}
                  className="flex items-center gap-1.5 px-2 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800 border border-emerald-200 rounded-md text-[10px] font-bold transition-colors"
                >
                  <Link className="w-3 h-3" />
                  Kirim Akses Portal
                </button>
              </div>
            )}
          </div>
        );
      })}

      {/* Generate link button (unlocked for multi-sibling / additional invoices) */}
      {canCreateInvoice && (
        <button
          onClick={() => {
            setRegistrationMode("NEW_STUDENT");
            if (existingStudents.length > 0 && !targetUserId) {
              setTargetUserId(existingStudents[0].id);
            }
            setError(null);
            setShowModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-lg border border-indigo-200 transition-colors w-fit"
        >
          <Plus className="w-3.5 h-3.5" />
          {lead.invoices.length > 0
            ? "Tambah Link Pendaftaran (Siswa Lain)"
            : "Generate Link Pendaftaran"}
        </button>
      )}

      {/* ── Generate Link Modal ─────────────────────────────────────────── */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-auto">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  🔗 Generate Link Pendaftaran
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate max-w-xs">
                  {lead.name}
                </p>
              </div>
              <button
                onClick={() => {
                  setShowModal(false);
                  setError(null);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateInvoice}>
              <div className="p-5 flex flex-col gap-4 max-h-[72vh] overflow-y-auto">
                {error && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                    {error}
                  </p>
                )}

                {/* Explicit Registration Mode when Parent WA already has existing student(s) */}
                {hasExistingStudents && (
                  <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col gap-2.5">
                    <label className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                      Status Pendaftar (No. WA Terdaftar)
                    </label>
                    <div className="grid grid-cols-1 gap-2">
                      <label
                        className={`flex items-start gap-2.5 p-2.5 rounded-xl border-2 cursor-pointer transition-colors ${
                          registrationMode === "NEW_STUDENT"
                            ? "border-indigo-500 bg-white"
                            : "border-amber-200/70 bg-white/60 hover:bg-white"
                        }`}
                      >
                        <input
                          type="radio"
                          checked={registrationMode === "NEW_STUDENT"}
                          onChange={() => setRegistrationMode("NEW_STUDENT")}
                          className="mt-0.5 accent-indigo-600"
                        />
                        <div className="text-xs">
                          <div className="font-bold text-slate-800">
                            Siswa Baru / Kakak-Adik (Default)
                          </div>
                          <div className="text-slate-500">
                            Kena biaya daftar Rp 100.000 &amp; buat akun baru (ID Login: WA-2, WA-3, dst.)
                          </div>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-2.5 p-2.5 rounded-xl border-2 cursor-pointer transition-colors ${
                          registrationMode === "REPEAT_ORDER"
                            ? "border-emerald-500 bg-white"
                            : "border-amber-200/70 bg-white/60 hover:bg-white"
                        }`}
                      >
                        <input
                          type="radio"
                          checked={registrationMode === "REPEAT_ORDER"}
                          onChange={() => {
                            setRegistrationMode("REPEAT_ORDER");
                            if (!targetUserId && existingStudents[0]) {
                              setTargetUserId(existingStudents[0].id);
                            }
                          }}
                          className="mt-0.5 accent-emerald-600"
                        />
                        <div className="text-xs">
                          <div className="font-bold text-slate-800">
                            Repeat Order (Siswa Lama)
                          </div>
                          <div className="text-slate-500">
                            Bebas biaya daftar — tambahkan program ke akun siswa lama
                          </div>
                        </div>
                      </label>
                    </div>

                    {registrationMode === "REPEAT_ORDER" && (
                      <div className="flex flex-col gap-1 pt-1">
                        <label className="text-[11px] font-bold text-amber-900">
                          Pilih Akun Siswa Lama:
                        </label>
                        <select
                          value={targetUserId}
                          onChange={(e) => setTargetUserId(e.target.value)}
                          required
                          className="w-full p-2 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-emerald-500"
                        >
                          <option value="">-- Pilih Siswa --</option>
                          {existingStudents.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name} (ID Login: {st.loginId})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {/* Payment type */}
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">
                    Jenis Tagihan
                  </label>
                  <div className="flex gap-3">
                    {(["DP", "FULL"] as const).map((pt) => (
                      <label
                        key={pt}
                        className={`flex-1 flex items-center gap-2.5 px-4 py-3 border-2 rounded-xl cursor-pointer transition-colors ${
                          paymentType === pt
                            ? "border-indigo-500 bg-indigo-50"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <input
                          type="radio"
                          value={pt}
                          checked={paymentType === pt}
                          onChange={() => setPaymentType(pt)}
                          className="accent-indigo-600"
                        />
                        <div>
                          <div className="text-sm font-semibold text-slate-800">
                            {pt === "DP" ? "Down Payment (DP)" : "Pelunasan (Full)"}
                          </div>
                          <div className="text-xs text-slate-400">
                            {pt === "DP" ? "Bayar sebagian dulu" : "Bayar lunas sekarang"}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Payment Channel */}
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">
                    Metode Pembayaran
                  </label>
                  <div className="flex gap-3">
                    {(["TRANSFER", "CASH"] as const).map((pc) => (
                      <label
                        key={pc}
                        className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 border-2 rounded-xl cursor-pointer transition-colors ${
                          paymentChannel === pc
                            ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <input
                          type="radio"
                          value={pc}
                          checked={paymentChannel === pc}
                          onChange={() => setPaymentChannel(pc)}
                          className="hidden"
                        />
                        <span className="text-sm font-bold">
                          {pc === "TRANSFER" ? "Transfer" : "Cash On-Site"}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Program */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">
                    Program
                  </label>
                  <select
                    value={programName}
                    onChange={(e) => {
                      setProgramName(e.target.value);
                      setDuration("");
                      setError(null);
                    }}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-400 text-slate-800"
                  >
                    {PROGRAMS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                {/* Dynamic Duration Field */}
                {durationConfig.hasMultipleDurations ? (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">
                      Durasi
                    </label>
                    <select
                      value={duration}
                      onChange={(e) => {
                        setDuration(e.target.value);
                        setError(null);
                      }}
                      required
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-indigo-400 text-slate-800"
                    >
                      <option value="">-- Pilih Durasi --</option>
                      {durationConfig.options.map((opt) => {
                        const optPrice = calculateFinalPrice({
                          programName,
                          duration: opt.value,
                          isRepeatOrder,
                        }).totalAmount;
                        return (
                          <option key={opt.value} value={opt.value}>
                            {opt.label} ({formatRp(optPrice)})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                ) : (
                  <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Durasi Program
                    </span>
                    <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
                      {durationConfig.fixedDurationLabel} (Tetap)
                    </span>
                  </div>
                )}

                {/* Manual Discount Input (Available for ALL programs) */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">
                    Potongan Harga / Diskon (Rp){" "}
                    <span className="text-slate-400 font-normal normal-case">(Opsional)</span>
                  </label>
                  <input
                    type="number"
                    value={manualDiscountInput}
                    onChange={(e) => {
                      setManualDiscountInput(e.target.value);
                      setError(null);
                    }}
                    min="0"
                    max={normalPrice > 0 ? normalPrice : undefined}
                    step="1000"
                    placeholder="0"
                    className={`w-full p-2.5 bg-slate-50 border rounded-xl text-sm outline-none text-slate-800 ${
                      isDiscountNegative || isDiscountTooHigh
                        ? "border-red-400 focus:border-red-500 bg-red-50/30"
                        : "border-slate-200 focus:border-indigo-400"
                    }`}
                  />
                  {isDiscountNegative && (
                    <p className="text-xs text-red-600">Potongan harga tidak boleh kurang dari 0.</p>
                  )}
                  {isDiscountTooHigh && (
                    <p className="text-xs text-red-600">
                      Potongan harga melebihi harga normal ({formatRp(normalPrice)}).
                    </p>
                  )}
                </div>

                {/* Amount (Conditional: DP only) */}
                {paymentType === "DP" && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-widest">
                      Nominal DP yang dibayarkan (Rp)
                    </label>
                    <input
                      type="number"
                      value={dpAmount}
                      onChange={(e) => {
                        setDpAmount(e.target.value);
                        setError(null);
                      }}
                      required
                      min="1"
                      max={netTotal > 0 ? netTotal : undefined}
                      step="any"
                      placeholder="Contoh: 150000"
                      className={`w-full p-2.5 bg-slate-50 border rounded-xl text-sm outline-none text-slate-800 ${
                        isDpExceedsNet
                          ? "border-red-400 focus:border-red-500 bg-red-50/30"
                          : "border-slate-200 focus:border-indigo-400"
                      }`}
                    />
                    {isDpExceedsNet && (
                      <p className="text-xs text-red-600">
                        Nominal DP tidak boleh melebihi Total Tagihan ({formatRp(netTotal)}).
                      </p>
                    )}
                  </div>
                )}

                {/* Live Calculation Summary Preview */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-2 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-1.5">
                    <span className="font-bold text-slate-700 uppercase tracking-wider text-[11px]">
                      Ringkasan Tagihan
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {isRepeatOrder
                        ? "Repeat Order (Bebas Biaya Daftar)"
                        : `Termasuk Biaya Daftar ${formatRp(REGISTRATION_FEE)}`}
                    </span>
                  </div>

                  {!canCalculatePrice ? (
                    <p className="text-slate-400 italic py-1">
                      Pilih durasi terlebih dahulu untuk melihat rincian harga.
                    </p>
                  ) : (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>Harga Program</span>
                        <span className="font-semibold text-slate-800">{formatRp(normalPrice)}</span>
                      </div>

                      {safeDiscount > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span>Potongan Harga</span>
                          <span className="font-bold">- {formatRp(safeDiscount)}</span>
                        </div>
                      )}

                      <div className="flex justify-between pt-1.5 border-t border-slate-200 text-slate-900 font-bold text-sm">
                        <span>Total Tagihan</span>
                        <span className="text-indigo-700">{formatRp(netTotal)}</span>
                      </div>

                      {paymentType === "DP" && (
                        <div className="flex flex-col gap-1 pt-1.5 border-t border-dashed border-slate-200">
                          <div className="flex justify-between text-slate-600">
                            <span>Pembayaran DP</span>
                            <span className="font-semibold text-slate-800">
                              {formatRp(Number.isFinite(parsedDpPreview) && parsedDpPreview > 0 ? parsedDpPreview : 0)}
                            </span>
                          </div>
                          <div className="flex justify-between text-orange-700 font-bold">
                            <span>Sisa Pelunasan</span>
                            <span>{formatRp(remainingDuePreview)}</span>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="p-5 border-t border-slate-100 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    setError(null);
                  }}
                  disabled={isPending}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    isPending ||
                    !canCalculatePrice ||
                    isDiscountNegative ||
                    isDiscountTooHigh ||
                    isDpExceedsNet
                  }
                  className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm disabled:opacity-50"
                >
                  {isPending ? "Membuat..." : "🔗 Buat & Dapatkan Link"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Verify Payment Modal ─────────────────────────────────────────── */}
      {verifyModalInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-auto">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  📋 {verifyModalInv.paidAmount && verifyModalInv.paidAmount > 0 && verifyModalInv.paidAmount < (verifyModalInv.totalAmount || 0)
                      ? "Tinjau Bukti Pembayaran (Verifikasi Pelunasan)" 
                      : "Tinjau Bukti Pembayaran (Verifikasi DP)"}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {verifyModalInv.invoiceNumber}
                </p>
              </div>
              <button
                onClick={() => setVerifyModalInv(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-6 max-h-[60vh] overflow-y-auto">
              {/* Ringkasan Siswa */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-widest mb-3">
                  Informasi Siswa
                </h3>
                <div className="grid grid-cols-2 gap-y-2 text-sm">
                  <div className="text-slate-500">Nama Lengkap</div>
                  <div className="font-semibold text-slate-800">
                    {verifyModalInv.studentData?.name || "-"}
                  </div>
                  <div className="text-slate-500">Program</div>
                  <div className="font-semibold text-slate-800">
                    {verifyModalInv.studentData?.program || verifyModalInv.programName}
                  </div>
                  <div className="text-slate-500">No WhatsApp</div>
                  <div className="font-semibold text-slate-800">
                    {verifyModalInv.studentData?.whatsapp || "-"}
                  </div>
                  {/* Ekstra Data Pendaftaran */}
                  {Object.entries(verifyModalInv.studentData || {})
                    .filter(
                      ([k, v]) =>
                        v &&
                        ![
                          "name",
                          "program",
                          "whatsapp",
                          "activeProgram",
                          "programBatch",
                          "durationOption",
                          "batchSchedule",
                          "startDate",
                          "lockedProgramType",
                          "lockedDurationOption",
                          "manualDiscount",
                          "paymentChannel",
                          "paymentType",
                          "isRepeatOrder",
                          "targetUserId",
                          "createdLoginId",
                          "notes",
                        ].includes(k)
                    )
                    .map(([key, value]) => {
                      const labelMap: Record<string, string> = {
                        email: "Email",
                        school: "Status Kesibukan",
                        gender: "Jenis Kelamin",
                        birthPlace: "Tempat Lahir",
                        birthDate: "Tanggal Lahir",
                        occupation: "Kesibukan Detail",
                        discoverySource: "Sumber Info",
                        address: "Alamat",
                        tshirtSize: "Ukuran Kaos",
                      };
                      return (
                        <div key={key} className="contents">
                          <div className="text-slate-500">{labelMap[key] || key}</div>
                          <div className="font-semibold text-slate-800">
                            {key === "tshirtSize" ? (
                              <span className="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded uppercase font-bold tracking-widest">{String(value)}</span>
                            ) : (
                              String(value)
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Rincian Tagihan */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-widest mb-3">
                  Informasi Tagihan
                </h3>
                {(() => {
                  const invNetTotal = verifyModalInv.totalAmount || 0;
                  const invDiscount = verifyModalInv.manualDiscount || 0;
                  const invGrossPrice = invNetTotal + invDiscount;
                  const invPaid = verifyModalInv.paidAmount || 0;
                  const invRemaining = Math.max(0, invNetTotal - invPaid);
                  const isVerifyPelunasan = (verifyModalInv.cashflows?.length || 0) > 0;
                  const isVerifyDp = invPaid > 0 && invPaid < invNetTotal;

                  return (
                    <div className="grid grid-cols-2 gap-y-2 text-sm">
                      <div className="text-slate-500">Harga Program</div>
                      <div className="font-semibold text-slate-800 text-right">
                        {formatRp(invGrossPrice)}
                      </div>

                      {invDiscount > 0 && (
                        <>
                          <div className="text-emerald-700">Potongan Harga</div>
                          <div className="font-semibold text-emerald-700 text-right">
                            - {formatRp(invDiscount)}
                          </div>
                        </>
                      )}

                      <div className="text-slate-600 font-semibold pt-1 border-t border-slate-200">
                        Total Tagihan
                      </div>
                      <div className="font-bold text-slate-900 text-right pt-1 border-t border-slate-200">
                        {formatRp(invNetTotal)}
                      </div>

                      {isVerifyPelunasan ? (
                        <>
                          <div className="text-slate-500">Pembayaran DP</div>
                          <div className="font-semibold text-slate-800 text-right">
                            {formatRp(invPaid)}
                          </div>
                          <div className="text-slate-600 font-semibold">Sisa Pelunasan</div>
                          <div className="font-bold text-indigo-700 text-lg text-right">
                            {formatRp(invRemaining)}
                          </div>
                        </>
                      ) : isVerifyDp ? (
                        <>
                          <div className="text-slate-600 font-semibold">Pembayaran DP</div>
                          <div className="font-bold text-indigo-700 text-lg text-right">
                            {formatRp(invPaid)}
                          </div>
                          <div className="text-orange-700 font-semibold">Sisa Pelunasan</div>
                          <div className="font-bold text-orange-700 text-right">
                            {formatRp(invRemaining)}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-slate-600 font-semibold">Nominal Pembayaran</div>
                          <div className="font-bold text-indigo-700 text-lg text-right">
                            {formatRp(invPaid)}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Bukti Transfer / Pembayaran Tunai */}
              {verifyModalInv.paymentMethod === "CASH" || (verifyModalInv.studentData as any)?.paymentChannel === "CASH" ? (
                <div className="p-4 bg-orange-50 border border-orange-200 rounded-lg mb-4">
                  <h4 className="font-bold text-orange-800 mb-2">Pembayaran Tunai (Cash On-Site)</h4>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      required 
                      checked={isCashConfirmed} 
                      onChange={(e) => setIsCashConfirmed(e.target.checked)} 
                      className="mt-1 w-4 h-4 accent-orange-600"
                    />
                    <span className="text-sm font-medium text-orange-900 leading-tight">
                      Saya selaku Admin mengonfirmasi telah menerima pembayaran tunai dari murid ini.
                    </span>
                  </label>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-widest flex items-center justify-between">
                    <span>Foto Bukti Transfer</span>
                    {verifyModalInv.paymentProof && (
                      <a
                        href={verifyModalInv.paymentProof}
                        target="_blank"
                        rel="noreferrer"
                        className="text-indigo-600 hover:text-indigo-800 text-[10px] capitalize font-medium flex items-center gap-1"
                      >
                        Buka di tab baru <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </h3>
                  <div className="bg-slate-100 rounded-xl border border-slate-200 flex items-center justify-center p-2 min-h-[200px]">
                    {verifyModalInv.paymentProof ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={verifyModalInv.paymentProof}
                        alt="Bukti Transfer"
                        className="max-h-80 w-auto object-contain rounded-md"
                      />
                    ) : (
                      <p className="text-sm text-slate-400 font-medium my-10">
                        Bukti transfer tidak ditemukan.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="p-5 border-t border-slate-100 flex justify-end gap-3 bg-slate-50">
              <button
                type="button"
                onClick={() => setVerifyModalInv(null)}
                disabled={isPending}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const method = (verifyModalInv.studentData as any)?.paymentChannel === "CASH" ? "CASH" : "TRANSFER";
                  handleApprove(verifyModalInv.id, method);
                }}
                disabled={isPending || ((verifyModalInv.studentData as any)?.paymentChannel === "CASH" && !isCashConfirmed)}
                className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm disabled:opacity-50 flex items-center gap-2"
              >
                {isPending ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    Memproses...
                  </span>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" /> Setujui Pembayaran
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Approve success modal ────────────────────────────────────────── */}
      {approveMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h2 className="text-base font-bold text-emerald-700">
                ✅ Pembayaran Disetujui!
              </h2>
              <button
                onClick={() => setApproveMsg(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-4">
              <p className="text-xs text-slate-500 font-semibold uppercase tracking-widest">
                Template Pesan WhatsApp
              </p>
              <pre className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
                {approveMsg}
              </pre>
              <button
                onClick={() => navigator.clipboard.writeText(approveMsg)}
                className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm transition-colors"
              >
                <Copy className="w-4 h-4" />
                Copy ke Clipboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
