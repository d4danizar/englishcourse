import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import {
  generateParticipationCertificatePdf,
  type ParticipationCertificateData,
  type ParticipationLayoutOverrides,
} from "@/lib/participation-certificate-pdf";
import { generateEvaluationCertificatePdf } from "@/lib/evaluation-certificate-pdf";

const ALLOWED_ROLES = ["SUPER_ADMIN", "MANAGER", "CS"];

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
    const mode = body?.mode === "EVALUATION" ? "EVALUATION" : "PARTICIPATION";

    if (mode === "EVALUATION") {
      const payload = body?.data ?? body ?? {};
      const { pdfBytes, pageWidth, pageHeight } =
        await generateEvaluationCertificatePdf({
          participantName: String(payload.participantName || "").trim(),
          certificateNumber: String(payload.certificateNumber || "").trim(),
          programName: String(payload.programName || payload.programTitle || "General Program").trim(),
          pronunciationScore: parseOptionalScore(payload.pronunciationScore),
          vocabularyScore: parseOptionalScore(payload.vocabularyScore),
          fluencyScore: parseOptionalScore(payload.fluencyScore),
          overallScore: parseOptionalScore(payload.overallScore),
          issueDate: String(payload.issueDate || "").trim(),
        });

      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'inline; filename="preview-sertifikat-evaluasi.pdf"',
          "Cache-Control": "no-store",
          "X-PDF-Width": String(pageWidth),
          "X-PDF-Height": String(pageHeight),
          "X-Template-File": encodeURIComponent("certificate-template.pdf"),
        },
      });
    }

    const data: ParticipationCertificateData = {
      programTitle: String(body?.programTitle ?? body?.data?.programTitle ?? ""),
      participantName: String(body?.participantName ?? body?.data?.participantName ?? ""),
      certificateNumber: String(body?.certificateNumber ?? body?.data?.certificateNumber ?? ""),
      programDetail: String(body?.programDetail ?? body?.data?.programDetail ?? ""),
      eventDate: String(body?.eventDate ?? body?.data?.eventDate ?? ""),
      issueDate: String(body?.issueDate ?? body?.data?.issueDate ?? ""),
    };

    const layoutOverrides: ParticipationLayoutOverrides | undefined =
      body?.layoutOverrides ?? body?.layout ?? undefined;

    const { pdfBytes, pageWidth, pageHeight, templateFile } =
      await generateParticipationCertificatePdf(data, layoutOverrides);

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="preview-sertifikat-keikutsertaan.pdf"',
        "Cache-Control": "no-store",
        "X-PDF-Width": String(pageWidth),
        "X-PDF-Height": String(pageHeight),
        "X-Template-File": encodeURIComponent(templateFile),
      },
    });
  } catch (error: any) {
    console.error("[bulk-certificates/preview] PDF generation error:", error);
    return NextResponse.json(
      { error: error?.message || "Gagal merender preview PDF sertifikat." },
      { status: 500 }
    );
  }
}
