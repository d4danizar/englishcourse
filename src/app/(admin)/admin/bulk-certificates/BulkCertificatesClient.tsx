"use client";

import React, { useState, useRef, useMemo } from "react";
import Link from "next/link";
import {
  buildSafeZipFilename,
  type BulkCertificateMode,
  type BulkGeneratedFile,
} from "@/lib/bulk-certificate-types";
import {
  Upload,
  Download,
  Plus,
  Trash2,
  Eye,
  FileArchive,
  Sliders,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Award,
  GraduationCap,
} from "lucide-react";

interface BulkRow {
  id: string;
  participantName: string;
  certificateNumber: string;
  // Participation optional per-row overrides
  programTitleOverride: string;
  programDetailOverride: string;
  eventDateOverride: string;
  issueDateOverride: string;
  // Evaluation fields
  programNameOverride: string;
  pronunciationScore: string;
  vocabularyScore: string;
  fluencyScore: string;
}

const CHUNK_SIZE = 5;

function createEmptyRow(partial?: Partial<BulkRow>): BulkRow {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    participantName: "",
    certificateNumber: "",
    programTitleOverride: "",
    programDetailOverride: "",
    eventDateOverride: "",
    issueDateOverride: "",
    programNameOverride: "",
    pronunciationScore: "",
    vocabularyScore: "",
    fluencyScore: "",
    ...partial,
  };
}

function getTodayIndonesianDate(): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
}

function formatAutoCertNumber(
  startNumberStr: string,
  suffix: string,
  zeroBasedIndex: number
): string {
  const cleanStart = startNumberStr.trim();
  const cleanSuffix = suffix.trim();
  if (!cleanStart && !cleanSuffix) return "";
  const parsedStart = parseInt(cleanStart || "1", 10);
  const startNum = Number.isFinite(parsedStart) && parsedStart >= 0 ? parsedStart : 1;
  const padLen = Math.max(1, cleanStart.length || 3);
  const currentNum = startNum + zeroBasedIndex;
  return `${String(currentNum).padStart(padLen, "0")}${cleanSuffix}`;
}

function pickColumnValue(rawRow: Record<string, any>, aliases: string[]): string {
  const keys = Object.keys(rawRow);
  for (const alias of aliases) {
    const target = alias.toLowerCase();
    const matchedKey = keys.find(
      (k) => k.trim().toLowerCase() === target || k.trim().toLowerCase().includes(target)
    );
    if (matchedKey !== undefined && rawRow[matchedKey] !== null && rawRow[matchedKey] !== undefined) {
      const val = String(rawRow[matchedKey]).trim();
      if (val !== "") return val;
    }
  }
  return "";
}

export function BulkCertificatesClient() {
  const [mode, setMode] = useState<BulkCertificateMode>("PARTICIPATION");

  // Global Batch Metadata
  const [programTitle, setProgramTitle] = useState("English Fun Day");
  const [programDetail, setProgramDetail] = useState("English Fun Day 2 Hari");
  const [eventDate, setEventDate] = useState("15 - 16 Desember 2026");
  const [issueDate, setIssueDate] = useState(
    () => `Sukoharjo, ${getTodayIndonesianDate()}`
  );
  const [certStartNumber, setCertStartNumber] = useState("001");
  const [certNumberSuffix, setCertNumberSuffix] = useState("/EFD/KIS/XII/2026");

  // Editable Participant Rows
  const [rows, setRows] = useState<BulkRow[]>([
    createEmptyRow({
      participantName: "Bima Arya Pratama",
      pronunciationScore: "4.5",
      vocabularyScore: "4.0",
      fluencyScore: "4.5",
    }),
  ]);

  // Upload & Error State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadInfo, setUploadInfo] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Quick Single-Row Preview Modal State
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>("");
  const [previewLoadingRowId, setPreviewLoadingRowId] = useState<string | null>(null);

  // Chunked ZIP Generation State
  const [isGenerating, setIsGenerating] = useState(false);
  const [progressDone, setProgressDone] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const cancelRef = useRef(false);

  const validRows = useMemo(
    () => rows.filter((r) => r.participantName.trim().length > 0),
    [rows]
  );

  const handleModeSwitch = (nextMode: BulkCertificateMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setErrorMsg(null);
    setSuccessMsg(null);
    if (nextMode === "EVALUATION") {
      if (programTitle === "English Fun Day") {
        setProgramTitle("Conversation (Regular)");
      }
      if (issueDate.startsWith("Sukoharjo, ")) {
        setIssueDate(getTodayIndonesianDate());
      }
      if (certNumberSuffix === "/EFD/KIS/XII/2026") {
        setCertNumberSuffix("/KIS/XII/2026");
      }
    } else {
      if (programTitle === "Conversation (Regular)") {
        setProgramTitle("English Fun Day");
      }
      if (!issueDate.includes(",")) {
        setIssueDate(`Sukoharjo, ${getTodayIndonesianDate()}`);
      }
      if (certNumberSuffix === "/KIS/XII/2026") {
        setCertNumberSuffix("/EFD/KIS/XII/2026");
      }
    }
  };

  // Resolve effective payload for a single row
  const resolveRowPayload = (row: BulkRow, indexZeroBased: number) => {
    const autoCertNo = formatAutoCertNumber(
      certStartNumber,
      certNumberSuffix,
      indexZeroBased
    );
    const effectiveCertNo = row.certificateNumber.trim() || autoCertNo;
    const effectiveIssueDate = row.issueDateOverride.trim() || issueDate.trim();

    if (mode === "EVALUATION") {
      return {
        rowIndex: indexZeroBased + 1,
        participantName: row.participantName.trim(),
        certificateNumber: effectiveCertNo,
        programName: row.programNameOverride.trim() || programTitle.trim() || "General Program",
        pronunciationScore: row.pronunciationScore.trim() || null,
        vocabularyScore: row.vocabularyScore.trim() || null,
        fluencyScore: row.fluencyScore.trim() || null,
        issueDate: effectiveIssueDate,
      };
    }

    return {
      rowIndex: indexZeroBased + 1,
      programTitle: row.programTitleOverride.trim() || programTitle.trim(),
      participantName: row.participantName.trim(),
      certificateNumber: effectiveCertNo,
      programDetail: row.programDetailOverride.trim() || programDetail.trim(),
      eventDate: row.eventDateOverride.trim() || eventDate.trim(),
      issueDate: effectiveIssueDate,
    };
  };

  // Download Dynamic Excel Template (.xlsx)
  const handleDownloadTemplate = async () => {
    try {
      const XLSX = await import("xlsx");
      let sampleRows: Record<string, any>[];
      let sheetName: string;
      let fileName: string;

      if (mode === "EVALUATION") {
        sheetName = "Sertifikat_Evaluasi";
        fileName = "Template_Bulk_Sertifikat_Evaluasi.xlsx";
        sampleRows = [
          {
            "Nama Peserta": "Bima Arya Pratama",
            "No Sertifikat": "",
            "Program": "",
            "Pronunciation": 4.5,
            "Vocabulary": 4.0,
            "Fluency": 4.5,
            "Tanggal Terbit": "",
          },
          {
            "Nama Peserta": "Siti Aisyah Rahmawati",
            "No Sertifikat": "",
            "Program": "",
            "Pronunciation": 4.0,
            "Vocabulary": 4.5,
            "Fluency": 4.0,
            "Tanggal Terbit": "",
          },
        ];
      } else {
        sheetName = "Sertifikat_Keikutsertaan";
        fileName = "Template_Bulk_Sertifikat_Keikutsertaan.xlsx";
        sampleRows = [
          {
            "Nama Peserta": "Bima Arya Pratama",
            "No Sertifikat": "",
            "Judul Program": "",
            "Detail Program": "",
            "Tanggal Kegiatan": "",
            "Tanggal Terbit": "",
          },
          {
            "Nama Peserta": "Siti Aisyah Rahmawati",
            "No Sertifikat": "",
            "Judul Program": "",
            "Detail Program": "",
            "Tanggal Kegiatan": "",
            "Tanggal Terbit": "",
          },
        ];
      }

      const worksheet = XLSX.utils.json_to_sheet(sampleRows);
      worksheet["!cols"] = Object.keys(sampleRows[0]).map((key) => ({
        wch: Math.max(key.length + 6, 22),
      }));

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
      XLSX.writeFile(workbook, fileName);
    } catch (err) {
      console.error(err);
      setErrorMsg("Gagal membuat file template Excel.");
    }
  };

  // Upload & Parse Excel / CSV (.xlsx, .xls, .csv)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    setUploadInfo(null);
    setSuccessMsg(null);

    try {
      const XLSX = await import("xlsx");
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        throw new Error("File tidak memiliki sheet yang valid.");
      }

      const worksheet = workbook.Sheets[firstSheetName];
      const rawJson = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, {
        defval: "",
      });

      if (rawJson.length === 0) {
        throw new Error("File kosong — tidak ada baris peserta ditemukan.");
      }

      const parsedRows: BulkRow[] = [];
      for (const raw of rawJson) {
        const name = pickColumnValue(raw, [
          "nama peserta",
          "nama lengkap",
          "nama",
          "name",
          "participant",
        ]);
        if (!name) continue;

        parsedRows.push(
          createEmptyRow({
            participantName: name,
            certificateNumber: pickColumnValue(raw, [
              "no sertifikat",
              "nomor sertifikat",
              "certificate number",
              "no_sertifikat",
            ]),
            programTitleOverride: pickColumnValue(raw, [
              "judul program",
              "program title",
            ]),
            programDetailOverride: pickColumnValue(raw, [
              "detail program",
              "program detail",
            ]),
            eventDateOverride: pickColumnValue(raw, [
              "tanggal kegiatan",
              "tanggal keikutsertaan",
              "event date",
            ]),
            issueDateOverride: pickColumnValue(raw, [
              "tanggal terbit",
              "tanggal penerbitan",
              "issue date",
            ]),
            programNameOverride: pickColumnValue(raw, [
              "program",
              "nama program",
            ]),
            pronunciationScore: pickColumnValue(raw, [
              "pronunciation",
              "pelafalan",
            ]),
            vocabularyScore: pickColumnValue(raw, [
              "vocabulary",
              "vocab",
              "kosakata",
            ]),
            fluencyScore: pickColumnValue(raw, [
              "fluency",
              "speaking",
              "kelancaran",
            ]),
          })
        );
      }

      if (parsedRows.length === 0) {
        throw new Error(
          'Tidak ditemukan kolom "Nama Peserta" / "Nama" yang terisi pada file.'
        );
      }

      setRows(parsedRows);
      setUploadInfo(
        `Berhasil memuat ${parsedRows.length} peserta dari "${file.name}".`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal membaca file Excel/CSV.");
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  // Row mutations
  const updateRow = (id: string, field: keyof BulkRow, value: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: value } : r))
    );
  };

  const addRow = () => {
    setRows((prev) => [...prev, createEmptyRow()]);
  };

  const deleteRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const clearAllRows = () => {
    if (rows.length > 0 && !confirm("Hapus semua baris peserta di tabel?")) return;
    setRows([]);
    setUploadInfo(null);
    setSuccessMsg(null);
  };

  // Quick Preview (1 Row)
  const handleQuickPreview = async (row: BulkRow, indexZeroBased: number) => {
    if (!row.participantName.trim()) {
      setErrorMsg("Isi Nama Peserta terlebih dahulu untuk preview.");
      return;
    }

    setErrorMsg(null);
    setPreviewLoadingRowId(row.id);

    try {
      const payload = resolveRowPayload(row, indexZeroBased);
      const res = await fetch("/api/admin/bulk-certificates/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          data: payload,
        }),
      });

      if (!res.ok) {
        let msg = `Gagal merender preview (HTTP ${res.status})`;
        try {
          const j = await res.json();
          if (j?.error) msg = j.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(url);
      setPreviewTitle(`${row.participantName} — ${payload.certificateNumber || "Tanpa No."}`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal merender preview sertifikat.");
    } finally {
      setPreviewLoadingRowId(null);
    }
  };

  const closePreviewModal = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewTitle("");
  };

  // Chunked Bulk Generate & Client-Side ZIP Bundling
  const handleGenerateZip = async () => {
    if (validRows.length === 0) {
      setErrorMsg("Tambahkan minimal 1 peserta dengan Nama Peserta yang terisi.");
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    setIsGenerating(true);
    cancelRef.current = false;
    setProgressDone(0);
    setProgressTotal(validRows.length);

    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const totalDigits = Math.max(2, String(validRows.length).length);
      const usedFilenames = new Set<string>();

      let processedCount = 0;

      for (let start = 0; start < validRows.length; start += CHUNK_SIZE) {
        if (cancelRef.current) {
          setErrorMsg(
            `Proses dibatalkan setelah ${processedCount} dari ${validRows.length} sertifikat.`
          );
          return;
        }

        const chunkRows = validRows.slice(start, start + CHUNK_SIZE);
        const chunkItems = chunkRows.map((row, idx) =>
          resolveRowPayload(row, start + idx)
        );

        const res = await fetch("/api/admin/bulk-certificates/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            items: chunkItems,
            totalDigits,
          }),
        });

        if (!res.ok) {
          let msg = `Gagal memproses batch ${start + 1}–${start + chunkRows.length} (HTTP ${res.status})`;
          try {
            const errJson = await res.json();
            if (errJson?.error) msg = errJson.error;
          } catch {
            // ignore
          }
          throw new Error(msg);
        }

        const data = (await res.json()) as { files: BulkGeneratedFile[] };
        for (const f of data.files || []) {
          // Ensure unique filename inside ZIP even if names repeat
          let finalName = f.filename;
          if (usedFilenames.has(finalName.toLowerCase())) {
            const base = finalName.replace(/\.pdf$/i, "");
            let copyNum = 2;
            while (usedFilenames.has(`${base}_${copyNum}.pdf`.toLowerCase())) {
              copyNum++;
            }
            finalName = `${base}_${copyNum}.pdf`;
          }
          usedFilenames.add(finalName.toLowerCase());
          zip.file(finalName, f.pdfBase64, { base64: true });
        }

        processedCount += chunkRows.length;
        setProgressDone(processedCount);
      }

      if (cancelRef.current) return;

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const zipFilename = buildSafeZipFilename(programTitle);
      const downloadUrl = URL.createObjectURL(zipBlob);

      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = zipFilename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);

      setSuccessMsg(
        `Berhasil mengunduh ${validRows.length} sertifikat dalam arsip "${zipFilename}".`
      );
    } catch (err: any) {
      console.error("[BulkCertificatesClient] ZIP generation error:", err);
      setErrorMsg(err?.message || "Terjadi kesalahan saat generate ZIP sertifikat.");
    } finally {
      setIsGenerating(false);
    }
  };

  const progressPct =
    progressTotal > 0 ? Math.round((progressDone / progressTotal) * 100) : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              📜 Bulk Sertifikat Generator (ZIP)
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Stateless • Sekolah &amp; Korporat
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Generate ratusan sertifikat PDF secara massal dalam 1 file ZIP tanpa menulis ke database.
          </p>
        </div>

        <Link
          href="/admin/bulk-certificates/test"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-colors shrink-0 w-fit"
        >
          <Sliders className="w-3.5 h-3.5" />
          Kalibrasi Template
        </Link>
      </div>

      {/* Mode Toggle */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => handleModeSwitch("PARTICIPATION")}
          disabled={isGenerating}
          className={`p-4 rounded-2xl border-2 text-left transition-all flex items-start gap-3.5 ${
            mode === "PARTICIPATION"
              ? "border-indigo-600 bg-indigo-50/70 shadow-sm"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              mode === "PARTICIPATION"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-slate-900">
              Sertifikat Keikutsertaan (Tanpa Nilai)
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Cocok untuk English Fun Day, Outing Class, Workshop Sekolah, dan program kerjasama tanpa tabel skor.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleModeSwitch("EVALUATION")}
          disabled={isGenerating}
          className={`p-4 rounded-2xl border-2 text-left transition-all flex items-start gap-3.5 ${
            mode === "EVALUATION"
              ? "border-indigo-600 bg-indigo-50/70 shadow-sm"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              mode === "EVALUATION"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-slate-900">
              Sertifikat Evaluasi (Dengan Nilai)
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Menggunakan template sertifikat reguler dengan skor Pronunciation, Vocabulary, Fluency, dan Total Grade otomatis.
            </p>
          </div>
        </button>
      </div>

      {/* Global Batch Metadata Form */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
              1. Metadata Global Batch
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Diterapkan ke seluruh peserta (tetap dapat ditimpa secara manual per baris di tabel atau Excel).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-600 uppercase">
              {mode === "PARTICIPATION" ? "Nama Program (Judul)" : "Nama Program"}
            </label>
            <input
              type="text"
              value={programTitle}
              onChange={(e) => setProgramTitle(e.target.value)}
              placeholder={
                mode === "PARTICIPATION"
                  ? "Contoh: English Fun Day"
                  : "Contoh: Conversation (Regular)"
              }
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:bg-white focus:border-indigo-500 outline-none"
            />
          </div>

          {mode === "PARTICIPATION" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-600 uppercase">
                Nama Program (Detail)
              </label>
              <input
                type="text"
                value={programDetail}
                onChange={(e) => setProgramDetail(e.target.value)}
                placeholder="Contoh: English Fun Day 2 Hari"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:bg-white focus:border-indigo-500 outline-none"
              />
            </div>
          )}

          {mode === "PARTICIPATION" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-600 uppercase">
                Tanggal Keikutsertaan
              </label>
              <input
                type="text"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                placeholder="Contoh: 15 - 16 Desember 2026"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:bg-white focus:border-indigo-500 outline-none"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-600 uppercase">
              Tempat &amp; Tanggal Penerbitan
            </label>
            <input
              type="text"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              placeholder={
                mode === "PARTICIPATION"
                  ? "Sukoharjo, 17 Desember 2026"
                  : "17 Desember 2026"
              }
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:bg-white focus:border-indigo-500 outline-none"
            />
          </div>
        </div>

        {/* Auto Certificate Number Pattern */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-end gap-3">
          <div className="flex flex-col gap-1 w-full md:w-32">
            <label className="text-[11px] font-bold text-slate-600 uppercase">
              Nomor Urut Awal
            </label>
            <input
              type="text"
              value={certStartNumber}
              onChange={(e) => setCertStartNumber(e.target.value)}
              placeholder="001"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-900 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex flex-col gap-1 flex-1">
            <label className="text-[11px] font-bold text-slate-600 uppercase">
              Format / Suffix Nomor Sertifikat (Opsional)
            </label>
            <input
              type="text"
              value={certNumberSuffix}
              onChange={(e) => setCertNumberSuffix(e.target.value)}
              placeholder="/EFD/KIS/XII/2026"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono font-semibold text-slate-900 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="text-xs text-slate-500 bg-white px-3 py-2 rounded-lg border border-slate-200 shrink-0">
            <span className="font-semibold text-slate-600">Preview Otomatis: </span>
            <span className="font-mono font-bold text-indigo-700">
              {formatAutoCertNumber(certStartNumber, certNumberSuffix, 0) || "-"}
            </span>
            {", "}
            <span className="font-mono text-slate-500">
              {formatAutoCertNumber(certStartNumber, certNumberSuffix, 1) || "-"}
            </span>
            ...
          </div>
        </div>
      </div>

      {/* Data Input & Editable Preview Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        {/* Toolbar */}
        <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
              2. Daftar Peserta ({validRows.length} siap diproses)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload Excel/CSV atau tambah &amp; edit langsung di tabel. Kosongkan No. Sertifikat untuk penomoran otomatis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-colors disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Download Template Excel
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition-colors disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              Upload Excel / CSV
            </button>

            <button
              type="button"
              onClick={addRow}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Tambah Baris
            </button>

            {rows.length > 0 && (
              <button
                type="button"
                onClick={clearAllRows}
                disabled={isGenerating}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Semua
              </button>
            )}
          </div>
        </div>

        {/* Status Banners */}
        {(uploadInfo || errorMsg || successMsg) && (
          <div className="px-5 pt-4 flex flex-col gap-2">
            {uploadInfo && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-blue-600" />
                <span>{uploadInfo}</span>
              </div>
            )}
            {successMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
            )}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        )}

        {/* Editable Table */}
        <div className="w-full overflow-x-auto p-5 pt-4">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-slate-50 border-y border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-3 w-12 text-center">#</th>
                <th className="py-2.5 px-3">Nama Peserta *</th>
                <th className="py-2.5 px-3 w-52">No. Sertifikat</th>
                {mode === "PARTICIPATION" ? (
                  <>
                    <th className="py-2.5 px-3 w-48">Detail Program (Opsional)</th>
                    <th className="py-2.5 px-3 w-44">Tgl Kegiatan (Opsional)</th>
                  </>
                ) : (
                  <>
                    <th className="py-2.5 px-3 w-44">Program (Opsional)</th>
                    <th className="py-2.5 px-2 w-24 text-center">Pronun.</th>
                    <th className="py-2.5 px-2 w-24 text-center">Vocab.</th>
                    <th className="py-2.5 px-2 w-24 text-center">Fluency</th>
                  </>
                )}
                <th className="py-2.5 px-3 w-36 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={mode === "PARTICIPATION" ? 6 : 8}
                    className="py-10 text-center text-slate-400 font-medium"
                  >
                    Belum ada peserta. Klik <strong>Upload Excel / CSV</strong> atau{" "}
                    <strong>Tambah Baris</strong>.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const autoNo = formatAutoCertNumber(
                    certStartNumber,
                    certNumberSuffix,
                    idx
                  );
                  const isPreviewing = previewLoadingRowId === row.id;

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="py-2 px-3 text-center font-mono font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={row.participantName}
                          onChange={(e) =>
                            updateRow(row.id, "participantName", e.target.value)
                          }
                          disabled={isGenerating}
                          placeholder="Nama lengkap peserta..."
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={row.certificateNumber}
                          onChange={(e) =>
                            updateRow(row.id, "certificateNumber", e.target.value)
                          }
                          disabled={isGenerating}
                          placeholder={autoNo || "Auto / Manual"}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-800 placeholder:text-slate-400 outline-none focus:border-indigo-500"
                        />
                      </td>

                      {mode === "PARTICIPATION" ? (
                        <>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={row.programDetailOverride}
                              onChange={(e) =>
                                updateRow(
                                  row.id,
                                  "programDetailOverride",
                                  e.target.value
                                )
                              }
                              disabled={isGenerating}
                              placeholder={programDetail || "Ikuti global"}
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 placeholder:text-slate-400 outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={row.eventDateOverride}
                              onChange={(e) =>
                                updateRow(
                                  row.id,
                                  "eventDateOverride",
                                  e.target.value
                                )
                              }
                              disabled={isGenerating}
                              placeholder={eventDate || "Ikuti global"}
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 placeholder:text-slate-400 outline-none focus:border-indigo-500"
                            />
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={row.programNameOverride}
                              onChange={(e) =>
                                updateRow(
                                  row.id,
                                  "programNameOverride",
                                  e.target.value
                                )
                              }
                              disabled={isGenerating}
                              placeholder={programTitle || "Ikuti global"}
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 placeholder:text-slate-400 outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max="100"
                              value={row.pronunciationScore}
                              onChange={(e) =>
                                updateRow(
                                  row.id,
                                  "pronunciationScore",
                                  e.target.value
                                )
                              }
                              disabled={isGenerating}
                              placeholder="1-5"
                              className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-center font-semibold text-slate-800 outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max="100"
                              value={row.vocabularyScore}
                              onChange={(e) =>
                                updateRow(
                                  row.id,
                                  "vocabularyScore",
                                  e.target.value
                                )
                              }
                              disabled={isGenerating}
                              placeholder="1-5"
                              className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-center font-semibold text-slate-800 outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max="100"
                              value={row.fluencyScore}
                              onChange={(e) =>
                                updateRow(row.id, "fluencyScore", e.target.value)
                              }
                              disabled={isGenerating}
                              placeholder="1-5"
                              className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-center font-semibold text-slate-800 outline-none focus:border-indigo-500"
                            />
                          </td>
                        </>
                      )}

                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuickPreview(row, idx)}
                            disabled={isGenerating || isPreviewing || !row.participantName.trim()}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition-colors disabled:opacity-40"
                            title="Preview PDF baris ini"
                          >
                            {isPreviewing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                            Preview
                          </button>

                          <button
                            type="button"
                            onClick={() => deleteRow(row.id)}
                            disabled={isGenerating}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-40"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Action & Progress Bar */}
        <div className="p-5 bg-slate-50 border-t border-slate-200 flex flex-col gap-3">
          {isGenerating && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-indigo-800">
                <span>
                  Memproses {progressDone} / {progressTotal} sertifikat ({progressPct}%)...
                </span>
                <button
                  type="button"
                  onClick={() => {
                    cancelRef.current = true;
                  }}
                  className="text-rose-600 hover:text-rose-800 underline"
                >
                  Batalkan
                </button>
              </div>
              <div className="w-full h-2.5 bg-indigo-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              Batch diproses bertahap (<strong>{CHUNK_SIZE} PDF/request</strong>) agar aman dari timeout hingga 200+ peserta.
              {mode === "EVALUATION" && (
                <span className="block text-[11px] text-slate-400 mt-0.5">
                  Catatan skor Evaluasi: Skala 1–5 otomatis dikonversi ke skala 0–10 (atau 0–100 untuk program EFK/EFT).
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleGenerateZip}
              disabled={isGenerating || validRows.length === 0}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold shadow-sm transition-colors disabled:opacity-50 shrink-0"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Memproses ({progressDone}/{progressTotal})...
                </>
              ) : (
                <>
                  <FileArchive className="w-4 h-4" />
                  Generate &amp; Download ZIP ({validRows.length} Sertifikat)
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Single-Row Quick Preview Modal */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Eye className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="text-sm font-bold text-slate-900 truncate">
                  Quick Preview: {previewTitle}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewUrl}
                  download={`Preview_${previewTitle.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold border border-indigo-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh PDF
                </a>
                <button
                  type="button"
                  onClick={closePreviewModal}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/70"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <iframe
              src={previewUrl}
              title="Quick Preview Sertifikat"
              className="w-full flex-1 border-0 bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}
