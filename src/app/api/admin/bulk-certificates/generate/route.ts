import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { generateParticipationCertificatePdf } from "@/lib/participation-certificate-pdf";
import { generateEvaluationCertificatePdf } from "@/lib/evaluation-certificate-pdf";
import {
  buildSafeCertificateFilename,
  type BulkCertificateMode,
  type BulkGeneratedFile,
} from "@/lib/bulk-certificate-types";

const ALLOWED_ROLES = ["SUPER_ADMIN", "MANAGER", "CS"];
const MAX_BATCH_SIZE = 15;

function parseOptionalScore(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(String(val).replace(",", "."));
  return Number.isFinite(num) && num > 0 ? num : null;
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Unauthorized. Harap login kembali." },
        { status: 401 }
      );
    }

    const userRole = String(session.user.role || "");
    if (!ALLOWED_ROLES.includes(userRole)) {
      return NextResponse.json(
        { error: "Forbidden. Anda tidak memiliki akses ke fitur ini." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const mode: BulkCertificateMode =
      body?.mode === "EVALUATION" ? "EVALUATION" : "PARTICIPATION";
    const items = Array.isArray(body?.items) ? body.items : [];
    const totalDigits =
      typeof body?.totalDigits === "number" && body.totalDigits >= 2
        ? Math.min(5, Math.floor(body.totalDigits))
        : 2;

    if (items.length === 0) {
      return NextResponse.json(
        { error: "Daftar peserta kosong." },
        { status: 400 }
      );
    }

    if (items.length > MAX_BATCH_SIZE) {
      return NextResponse.json(
        {
          error: `Maksimal ${MAX_BATCH_SIZE} sertifikat per batch request untuk mencegah timeout.`,
        },
        { status: 400 }
      );
    }

    const files: BulkGeneratedFile[] = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i] || {};
      const rowIndex =
        typeof item.rowIndex === "number" && item.rowIndex > 0
          ? item.rowIndex
          : i + 1;
      const participantName = String(item.participantName || "").trim();
      if (!participantName) {
        continue;
      }

      let pdfBytes: Uint8Array;

      if (mode === "EVALUATION") {
        const result = await generateEvaluationCertificatePdf({
          participantName,
          certificateNumber: String(item.certificateNumber || "").trim(),
          programName: String(item.programName || item.programTitle || "General Program").trim(),
          pronunciationScore: parseOptionalScore(item.pronunciationScore),
          vocabularyScore: parseOptionalScore(item.vocabularyScore),
          fluencyScore: parseOptionalScore(item.fluencyScore),
          overallScore: parseOptionalScore(item.overallScore),
          issueDate: String(item.issueDate || "").trim(),
        });
        pdfBytes = result.pdfBytes;
      } else {
        const result = await generateParticipationCertificatePdf({
          programTitle: String(item.programTitle || "").trim(),
          participantName,
          certificateNumber: String(item.certificateNumber || "").trim(),
          programDetail: String(item.programDetail || "").trim(),
          eventDate: String(item.eventDate || "").trim(),
          issueDate: String(item.issueDate || "").trim(),
        });
        pdfBytes = result.pdfBytes;
      }

      const filename = buildSafeCertificateFilename(
        rowIndex,
        participantName,
        totalDigits
      );

      files.push({
        filename,
        pdfBase64: Buffer.from(pdfBytes).toString("base64"),
      });
    }

    return NextResponse.json({ files }, { status: 200 });
  } catch (error: any) {
    console.error("[bulk-certificates/generate] Error:", error);
    return NextResponse.json(
      { error: error?.message || "Gagal membuat batch PDF sertifikat." },
      { status: 500 }
    );
  }
}
