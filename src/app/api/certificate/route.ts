import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveCertificateRawScores } from "@/lib/certificate-scores";
import { generateEvaluationCertificatePdf } from "@/lib/evaluation-certificate-pdf";

const enrollmentUserInclude = {
  attendances: {
    where: { status: "PRESENT" as const },
    include: {
      session: {
        select: { date: true },
      },
    },
  },
  StudentEvaluations: {
    select: {
      listeningScore: true,
      speakingScore: true,
      readingScore: true,
      pronunciationScore: true,
      vocabularyScore: true,
    },
  },
};

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return new NextResponse("Unauthorized. Harap login kembali.", { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const enrollmentIdParam = searchParams.get("enrollmentId");

    // =====================================================================
    // 1. FETCH CERTIFICATE & ENROLLMENT FROM DATABASE
    // =====================================================================
    let certificate = await prisma.certificate.findFirst({
      where: enrollmentIdParam
        ? { enrollmentId: enrollmentIdParam }
        : { enrollment: { userId: session.user.id } },
      orderBy: { issuedAt: "desc" },
      include: {
        enrollment: {
          include: {
            user: {
              include: enrollmentUserInclude,
            },
          },
        },
      },
    });

    // Fallback: if enrollment was approved before Certificate table existed, auto-create the Certificate record
    if (!certificate) {
      const approvedEnrollment = await prisma.enrollment.findFirst({
        where: enrollmentIdParam
          ? { id: enrollmentIdParam, isCertificateApproved: true }
          : { userId: session.user.id, isCertificateApproved: true },
        orderBy: { createdAt: "desc" },
        include: {
          user: {
            include: enrollmentUserInclude,
          },
        },
      });

      if (!approvedEnrollment) {
        return new NextResponse("E-Certificate belum tersedia untuk Anda.", { status: 403 });
      }

      const branchName = (approvedEnrollment.user?.branch || "KARTASURA").toUpperCase().substring(0, 3);
      const dateStr = new Date().toISOString().slice(2, 7).replace('-', '');
      const count = (await prisma.certificate.count()) + 1;
      const certNumber = `KIS/${branchName}/${dateStr}/${count.toString().padStart(4, '0')}`;

      const fallbackResolved = resolveCertificateRawScores({
        legacyCertificateScore: approvedEnrollment.certificateScore,
        descriptiveEvaluations: approvedEnrollment.user.StudentEvaluations,
        attendances: approvedEnrollment.user.attendances,
        enrollmentStartDate: approvedEnrollment.startDate,
        enrollmentEndDate: approvedEnrollment.endDate,
      });

      certificate = await prisma.certificate.create({
        data: {
          enrollmentId: approvedEnrollment.id,
          certificateNumber: certNumber,
          fluencyScore: fallbackResolved.fluency,
          pronunciationScore: fallbackResolved.pronunciation,
          vocabularyScore: fallbackResolved.vocabulary,
          finalScore: fallbackResolved.overallRaw ?? 0,
        },
        include: {
          enrollment: {
            include: {
              user: {
                include: enrollmentUserInclude,
              },
            },
          },
        },
      });
    }

    const enrollment = certificate.enrollment;
    const student = enrollment.user;

    // Security check: if user is a STUDENT, ensure they own this certificate
    if (session.user.role === "STUDENT" && enrollment.userId !== session.user.id) {
      return new NextResponse("Forbidden.", { status: 403 });
    }

    // =====================================================================
    // 2. RESOLVE REAL EVALUATION SCORES & CONVERT PROPORTIONALLY
    // =====================================================================
    const resolvedScores = resolveCertificateRawScores({
      certificate: {
        fluencyScore: certificate.fluencyScore,
        pronunciationScore: certificate.pronunciationScore,
        vocabularyScore: certificate.vocabularyScore,
        finalScore: certificate.finalScore,
      },
      legacyCertificateScore: enrollment.certificateScore,
      descriptiveEvaluations: student.StudentEvaluations,
      attendances: student.attendances,
      enrollmentStartDate: enrollment.startDate,
      enrollmentEndDate: enrollment.endDate,
    });

    // =====================================================================
    // 3. RENDER EVALUATION CERTIFICATE VIA SHARED STATELESS ENGINE
    // =====================================================================
    const issueDate = certificate.issuedAt ? new Date(certificate.issuedAt) : new Date();
    const printDate = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(issueDate);

    const { pdfBytes } = await generateEvaluationCertificatePdf({
      participantName: student.name,
      certificateNumber: certificate.certificateNumber,
      programName: enrollment.programType || "General Program",
      pronunciationScore: resolvedScores.pronunciation,
      vocabularyScore: resolvedScores.vocabulary,
      fluencyScore: resolvedScores.fluency,
      overallScore: resolvedScores.overallRaw,
      issueDate: printDate,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Sertifikat_${student.name.replace(/\s+/g, "_")}.pdf"`,
      },
    });
  } catch (error) {
    console.error("PDF Error:", error);
    return new NextResponse("Error generating PDF", { status: 500 });
  }
}
