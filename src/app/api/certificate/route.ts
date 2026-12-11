import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import fs from "fs";
import path from "path";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  resolveCertificateRawScores,
  convertToCertificateScale,
} from "@/lib/certificate-scores";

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
    // 3. LOAD PDF TEMPLATE & FONTS
    // =====================================================================
    const templatePath = path.join(
      process.cwd(),
      "public",
      "templates",
      "certificate-template.pdf"
    );

    let pdfDoc: PDFDocument;

    if (fs.existsSync(templatePath)) {
      const existingPdfBytes = fs.readFileSync(templatePath);
      pdfDoc = await PDFDocument.load(existingPdfBytes);
    } else {
      pdfDoc = await PDFDocument.create();
      pdfDoc.addPage([595.28, 841.89]);
    }

    pdfDoc.registerFontkit(fontkit);

    const regularFontPath = path.join(process.cwd(), "public", "fonts", "PlusJakartaSans-Regular.ttf");
    const boldFontPath = path.join(process.cwd(), "public", "fonts", "PlusJakartaSans-Bold.ttf");

    const regularFontBytes = fs.readFileSync(regularFontPath);
    const boldFontBytes = fs.readFileSync(boldFontPath);

    const normalFont = await pdfDoc.embedFont(regularFontBytes);
    const font = await pdfDoc.embedFont(boldFontBytes);

    const page = pdfDoc.getPages()[0];
    const { width: pageWidth } = page.getSize();

    const drawCenter = (
      text: string,
      centerX: number,
      y: number,
      size: number,
      textFont: any,
      textColor = rgb(0, 0, 0)
    ) => {
      const textWidth = textFont.widthOfTextAtSize(text, size);
      page.drawText(text, { x: centerX - textWidth / 2, y, size, font: textFont, color: textColor });
    };

    // =====================================================================
    // 4. DRAW STUDENT INFO — A4 Portrait (595 x 842)
    // =====================================================================

    // 1. NAMA MURID
    drawCenter(student.name, pageWidth / 2, 590, 24, font);

    // 2. NOMOR REGISTRASI / SERTIFIKAT
    page.drawText(certificate.certificateNumber, {
      x: 268,
      y: 551,
      size: 12,
      font: font,
      color: rgb(0, 0, 0),
    });

    // 3. NAMA PROGRAM
    const rawProgramName = enrollment.programType || "General Program";
    const displayProgramName =
      rawProgramName.toLowerCase() === "asrama" ? "English Camp" : rawProgramName;

    drawCenter(displayProgramName, pageWidth / 2, 495, 22, font);

    // =====================================================================
    // 5. DRAW SCORE TABLE
    // =====================================================================
    const colScoreCenterX = 270;
    const scoreSize = 15;

    const pronConverted = convertToCertificateScale(
      resolvedScores.pronunciation,
      rawProgramName
    );
    const vocabConverted = convertToCertificateScale(
      resolvedScores.vocabulary,
      rawProgramName
    );
    const fluencyConverted = convertToCertificateScale(
      resolvedScores.fluency,
      rawProgramName
    );
    const totalConverted = convertToCertificateScale(
      resolvedScores.overallRaw,
      rawProgramName
    );

    const pronDisplay = pronConverted.display;
    const vocabDisplay = vocabConverted.display;
    const fluencyDisplay = fluencyConverted.display;
    const totalDisplay = resolvedScores.hasAnyScore
      ? totalConverted.display
      : "Belum Dinilai";

    drawCenter(pronDisplay, colScoreCenterX, 400, scoreSize, font);
    drawCenter(vocabDisplay, colScoreCenterX, 362, scoreSize, font);
    drawCenter(fluencyDisplay, colScoreCenterX, 325, scoreSize, font);

    // Total Score (White text inside dark badge)
    drawCenter(
      totalDisplay,
      colScoreCenterX,
      287,
      resolvedScores.hasAnyScore ? scoreSize : 12,
      font,
      rgb(1, 1, 1)
    );

    // =====================================================================
    // 6. TANGGAL CETAK (ISSUED AT)
    // =====================================================================
    const issueDate = certificate.issuedAt ? new Date(certificate.issuedAt) : new Date();
    const printDate = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(issueDate);

    page.drawText(printDate, {
      x: 286,
      y: 232.3,
      size: 12,
      font,
      color: rgb(0, 0, 0),
    });

    // =====================================================================
    // 7. SERIALIZE & RETURN BUFFER
    // =====================================================================
    const pdfBytes = await pdfDoc.save();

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
