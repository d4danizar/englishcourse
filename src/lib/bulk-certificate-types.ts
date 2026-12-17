/**
 * Pure client-safe types and filename helpers for Bulk Certificate Generator.
 * Keep 100% free of Node built-ins (fs, path) and pdf-lib to stay Turbopack RSC-safe.
 */

import type { ParticipationCertificateData } from "./participation-certificate-layout";

export type BulkCertificateMode = "PARTICIPATION" | "EVALUATION";

export interface EvaluationCertificateData {
  participantName: string;
  certificateNumber: string;
  programName: string;
  /** Raw score (1-5, 0-10, or 0-100 for EFK/EFT). Converted proportionally by convertToCertificateScale. */
  pronunciationScore: number | null;
  vocabularyScore: number | null;
  fluencyScore: number | null;
  /** Optional explicit overall raw score; if omitted/null, computed as average of the 3 component scores. */
  overallScore?: number | null;
  /** Formatted Indonesian date string, e.g. "17 Desember 2026". */
  issueDate: string;
}

export interface BulkGenerateItemParticipation extends ParticipationCertificateData {
  rowIndex: number;
}

export interface BulkGenerateItemEvaluation extends EvaluationCertificateData {
  rowIndex: number;
}

export interface BulkGenerateRequest {
  mode: BulkCertificateMode;
  items: Array<BulkGenerateItemParticipation | BulkGenerateItemEvaluation>;
}

export interface BulkGeneratedFile {
  filename: string;
  pdfBase64: string;
}

export interface BulkGenerateResponse {
  files: BulkGeneratedFile[];
}

/** Builds a clean filesystem-safe PDF filename, e.g., "01_Budi_Santoso.pdf". */
export function buildSafeCertificateFilename(
  rowIndex: number,
  participantName: string,
  totalDigits: number = 2
): string {
  const padded = String(Math.max(1, rowIndex)).padStart(Math.max(2, totalDigits), "0");
  const cleanName = String(participantName || "Peserta")
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]/g, "")
    .replace(/\s+/g, "_")
    .slice(0, 60) || "Peserta";
  return `${padded}_${cleanName}.pdf`;
}

/** Builds a clean ZIP filename, e.g., "Sertifikat_English_Fun_Day_2026-12-17.zip". */
export function buildSafeZipFilename(programTitle: string): string {
  const cleanProg = String(programTitle || "Program")
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]/g, "")
    .replace(/\s+/g, "_")
    .slice(0, 50) || "Program";
  const todayStr = new Date().toISOString().split("T")[0];
  return `Sertifikat_${cleanProg}_${todayStr}.zip`;
}
