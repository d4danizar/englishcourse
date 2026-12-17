"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import type {
  ParticipationCertificateData,
  ParticipationFieldKey,
  ParticipationLayout,
  TextAlign,
  FontWeight,
} from "@/lib/participation-certificate-layout";
import {
  RefreshCw,
  Copy,
  Check,
  RotateCcw,
  FileText,
  Sparkles,
  Loader2,
  AlertCircle,
} from "lucide-react";

const DEFAULT_SAMPLE_DATA: ParticipationCertificateData = {
  programTitle: "English Fun Day",
  participantName: "Bima Arya Pratama",
  certificateNumber: "001/EFD/KIS/XII/2026",
  programDetail: "English Fun Day 2 Hari",
  eventDate: "15 - 16 Desember 2026",
  issueDate: "Sukoharjo, 17 Desember 2026",
};

const VERY_LONG_SAMPLE_NAME =
  "Muhammad Raditya Pradipta Kusumawardhana S.Pd.";

const FIELD_META: Array<{
  key: ParticipationFieldKey;
  label: string;
  hint: string;
}> = [
  {
    key: "programTitle",
    label: "1. Judul Program (programTitle)",
    hint: 'Di bawah "SERTIFIKAT" (centered)',
  },
  {
    key: "participantName",
    label: "2. Nama Peserta (participantName)",
    hint: 'Di bawah "Diberikan Kepada :" (auto-shrink jika panjang)',
  },
  {
    key: "certificateNumber",
    label: "3. Nomor Sertifikat (certificateNumber)",
    hint: 'Di sebelah kanan "No Sertifikat :" (left-aligned)',
  },
  {
    key: "programDetail",
    label: "4. Detail Program (programDetail)",
    hint: 'Antara "Atas partisipasinya..." dan "Di Kampung Inggris Solo..."',
  },
  {
    key: "eventDate",
    label: "5. Tanggal Kegiatan (eventDate)",
    hint: 'Di samping / bawah "Di Kampung Inggris Solo pada Tanggal"',
  },
  {
    key: "issueDate",
    label: "6. Tanggal Terbit (issueDate)",
    hint: 'Di atas "Director of Kampung Inggris Solo"',
  },
];

function cloneLayout(layout: ParticipationLayout): ParticipationLayout {
  return JSON.parse(JSON.stringify(layout)) as ParticipationLayout;
}

export function CalibrationSandboxClient({
  initialLayout,
  initialMeta,
}: {
  initialLayout: ParticipationLayout;
  initialMeta: {
    pageWidth: number;
    pageHeight: number;
    templateFile: string;
  };
}) {
  const [formData, setFormData] =
    useState<ParticipationCertificateData>(DEFAULT_SAMPLE_DATA);
  const [layout, setLayout] = useState<ParticipationLayout>(() =>
    cloneLayout(initialLayout)
  );
  const [canvasMeta, setCanvasMeta] = useState(initialMeta);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const pdfUrlRef = useRef<string | null>(null);

  const renderPreview = useCallback(
    async (
      targetData: ParticipationCertificateData,
      targetLayout: ParticipationLayout
    ) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/admin/bulk-certificates/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: targetData,
            layoutOverrides: targetLayout,
          }),
        });

        if (!res.ok) {
          let errMsg = `Gagal memuat preview (HTTP ${res.status})`;
          try {
            const errJson = await res.json();
            if (errJson?.error) errMsg = errJson.error;
          } catch {
            // ignore JSON parse failure
          }
          throw new Error(errMsg);
        }

        const headerWidth = Number(res.headers.get("X-PDF-Width"));
        const headerHeight = Number(res.headers.get("X-PDF-Height"));
        const headerTemplate = res.headers.get("X-Template-File");
        if (headerWidth > 0 && headerHeight > 0) {
          setCanvasMeta({
            pageWidth: headerWidth,
            pageHeight: headerHeight,
            templateFile: headerTemplate
              ? decodeURIComponent(headerTemplate)
              : initialMeta.templateFile,
          });
        }

        const blob = await res.blob();
        const nextUrl = URL.createObjectURL(blob);

        if (pdfUrlRef.current) {
          URL.revokeObjectURL(pdfUrlRef.current);
        }
        pdfUrlRef.current = nextUrl;
        setPdfUrl(nextUrl);
      } catch (err: any) {
        setError(err?.message || "Terjadi kesalahan saat merender PDF.");
      } finally {
        setIsLoading(false);
      }
    },
    [initialMeta.templateFile]
  );

  // Auto-render initial preview on mount and revoke blob URL on unmount
  useEffect(() => {
    renderPreview(DEFAULT_SAMPLE_DATA, initialLayout);
    return () => {
      if (pdfUrlRef.current) {
        URL.revokeObjectURL(pdfUrlRef.current);
      }
    };
  }, [renderPreview, initialLayout]);

  const handleFieldTextChange = (
    key: ParticipationFieldKey,
    value: string
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleLayoutNumberChange = (
    key: ParticipationFieldKey,
    prop: "x" | "y" | "fontSize",
    rawValue: string
  ) => {
    const parsed = parseFloat(rawValue);
    setLayout((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [prop]: Number.isFinite(parsed) ? parsed : 0,
      },
    }));
  };

  const handleLayoutSelectChange = (
    key: ParticipationFieldKey,
    prop: "align" | "weight",
    value: TextAlign | FontWeight
  ) => {
    setLayout((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [prop]: value,
      },
    }));
  };

  const handleToggleLongName = () => {
    const isCurrentlyLong = formData.participantName === VERY_LONG_SAMPLE_NAME;
    const nextName = isCurrentlyLong
      ? DEFAULT_SAMPLE_DATA.participantName
      : VERY_LONG_SAMPLE_NAME;
    const nextData = { ...formData, participantName: nextName };
    setFormData(nextData);
    renderPreview(nextData, layout);
  };

  const handleReset = () => {
    const resetLayout = cloneLayout(initialLayout);
    setFormData(DEFAULT_SAMPLE_DATA);
    setLayout(resetLayout);
    renderPreview(DEFAULT_SAMPLE_DATA, resetLayout);
  };

  const handleCopyLayoutJson = async () => {
    try {
      const jsonStr = JSON.stringify(layout, null, 2);
      await navigator.clipboard.writeText(jsonStr);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      alert("Gagal menyalin ke clipboard.");
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              🎯 Kalibrasi Sertifikat Keikutsertaan (Tanpa Nilai)
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
              Fase 1 • Stateless Sandbox
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Sesuaikan koordinat <code className="font-mono text-slate-700">x</code>,{" "}
            <code className="font-mono text-slate-700">y</code>, dan{" "}
            <code className="font-mono text-slate-700">fontSize</code> (origin 0,0 di pojok kiri bawah PDF), lalu klik{" "}
            <strong>Copy Layout JSON</strong> untuk mengunci posisi final.
          </p>
        </div>

        {/* Canvas Info Pill */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
            <div className="flex flex-col leading-tight">
              <span className="font-bold text-slate-800">
                Kanvas: {canvasMeta.pageWidth} × {canvasMeta.pageHeight} pt
              </span>
              <span className="text-[11px] text-slate-500 font-mono">
                {canvasMeta.templateFile} (Center X: {(canvasMeta.pageWidth / 2).toFixed(1)})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Panel: Inputs & Coordinates */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 flex flex-col gap-4">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100">
            <button
              type="button"
              onClick={() => renderPreview(formData, layout)}
              disabled={isLoading}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              Update Preview
            </button>

            <button
              type="button"
              onClick={handleCopyLayoutJson}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4" />
                  Tersalin!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy Layout JSON
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={isLoading}
              title="Reset ke nilai default"
              className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* 6 Field Calibration Cards */}
          <div className="flex flex-col gap-3.5 max-h-[calc(100vh-260px)] overflow-y-auto pr-1">
            {FIELD_META.map((field) => {
              const cfg = layout[field.key];
              const isLongActive =
                field.key === "participantName" &&
                formData.participantName === VERY_LONG_SAMPLE_NAME;

              return (
                <div
                  key={field.key}
                  className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        {field.label}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {field.hint}
                      </div>
                    </div>

                    {field.key === "participantName" && (
                      <button
                        type="button"
                        onClick={handleToggleLongName}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border shrink-0 transition-colors ${
                          isLongActive
                            ? "bg-amber-100 text-amber-800 border-amber-300"
                            : "bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        {isLongActive ? "Nama Normal" : "Test Nama Panjang"}
                      </button>
                    )}
                  </div>

                  {/* Text Sample Input */}
                  <input
                    type="text"
                    value={formData[field.key]}
                    onChange={(e) =>
                      handleFieldTextChange(field.key, e.target.value)
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />

                  {/* Numeric Coordinates & Typography */}
                  <div className="grid grid-cols-5 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        X (pt)
                      </span>
                      <input
                        type="number"
                        step={1}
                        value={cfg.x}
                        onChange={(e) =>
                          handleLayoutNumberChange(field.key, "x", e.target.value)
                        }
                        className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono font-semibold text-slate-800 outline-none focus:border-indigo-500"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Y (pt)
                      </span>
                      <input
                        type="number"
                        step={1}
                        value={cfg.y}
                        onChange={(e) =>
                          handleLayoutNumberChange(field.key, "y", e.target.value)
                        }
                        className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono font-semibold text-slate-800 outline-none focus:border-indigo-500"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Size
                      </span>
                      <input
                        type="number"
                        step={0.5}
                        min={6}
                        max={72}
                        value={cfg.fontSize}
                        onChange={(e) =>
                          handleLayoutNumberChange(
                            field.key,
                            "fontSize",
                            e.target.value
                          )
                        }
                        className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono font-semibold text-slate-800 outline-none focus:border-indigo-500"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Align
                      </span>
                      <select
                        value={cfg.align}
                        onChange={(e) =>
                          handleLayoutSelectChange(
                            field.key,
                            "align",
                            e.target.value as TextAlign
                          )
                        }
                        className="w-full px-1.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Font
                      </span>
                      <select
                        value={cfg.weight}
                        onChange={(e) =>
                          handleLayoutSelectChange(
                            field.key,
                            "weight",
                            e.target.value as FontWeight
                          )
                        }
                        className="w-full px-1.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                      >
                        <option value="bold">Bold</option>
                        <option value="regular">Regular</option>
                      </select>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Panel: Live PDF Preview Iframe */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col lg:sticky lg:top-6">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Live PDF Preview
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              {canvasMeta.pageWidth} × {canvasMeta.pageHeight} pt
            </span>
          </div>

          <div className="relative w-full h-[78vh] min-h-[600px] bg-slate-100">
            {isLoading && (
              <div className="absolute inset-0 z-10 bg-white/70 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-indigo-700">
                <Loader2 className="w-7 h-7 animate-spin" />
                <span className="text-xs font-bold">Merender PDF...</span>
              </div>
            )}

            {pdfUrl ? (
              <iframe
                src={pdfUrl}
                title="Preview Sertifikat Keikutsertaan"
                className="w-full h-full border-0"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-sm text-slate-400">
                Memuat preview sertifikat...
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
