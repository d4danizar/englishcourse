import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import fs from "fs";
import path from "path";
import { convertToCertificateScale } from "./certificate-scores";
import type { EvaluationCertificateData } from "./bulk-certificate-types";

export type { EvaluationCertificateData } from "./bulk-certificate-types";

// Lightweight module-level caches for stateless bulk performance
let cachedRegularFontBytes: Buffer | null = null;
let cachedBoldFontBytes: Buffer | null = null;
let cachedEvalTemplateBytes: Buffer | null = null;

function loadFontBytes(): { regular: Buffer; bold: Buffer } {
  if (!cachedRegularFontBytes) {
    cachedRegularFontBytes = fs.readFileSync(
      path.join(process.cwd(), "public", "fonts", "PlusJakartaSans-Regular.ttf")
    );
  }
  if (!cachedBoldFontBytes) {
    cachedBoldFontBytes = fs.readFileSync(
      path.join(process.cwd(), "public", "fonts", "PlusJakartaSans-Bold.ttf")
    );
  }
  return { regular: cachedRegularFontBytes, bold: cachedBoldFontBytes };
}

function loadEvaluationTemplateBytes(): Buffer | null {
  if (cachedEvalTemplateBytes) return cachedEvalTemplateBytes;
  const templatePath = path.join(
    process.cwd(),
    "public",
    "templates",
    "certificate-template.pdf"
  );
  if (fs.existsSync(templatePath)) {
    cachedEvalTemplateBytes = fs.readFileSync(templatePath);
    return cachedEvalTemplateBytes;
  }
  return null;
}

/**
 * Stateless PDF generator for the Regular Graded / Evaluation Certificate
 * (`public/templates/certificate-template.pdf`, A4 Portrait 595 x 842 pt).
 *
 * Used by BOTH `/api/certificate` (student portal) and `/api/admin/bulk-certificates/*`
 * (stateless bulk ZIP generator). Does NOT query Prisma.
 */
export async function generateEvaluationCertificatePdf(
  data: EvaluationCertificateData
): Promise<{
  pdfBytes: Uint8Array;
  pageWidth: number;
  pageHeight: number;
}> {
  const templateBytes = loadEvaluationTemplateBytes();

  let pdfDoc: PDFDocument;
  if (templateBytes) {
    pdfDoc = await PDFDocument.load(templateBytes);
  } else {
    pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([595.28, 841.89]);
  }

  pdfDoc.registerFontkit(fontkit);

  const { regular: regularFontBytes, bold: boldFontBytes } = loadFontBytes();
  await pdfDoc.embedFont(regularFontBytes);
  const font = await pdfDoc.embedFont(boldFontBytes);

  const page = pdfDoc.getPages()[0];
  const { width: pageWidth, height: pageHeight } = page.getSize();

  const drawCenter = (
    text: string,
    centerX: number,
    y: number,
    size: number,
    textFont: any,
    textColor = rgb(0, 0, 0),
    maxWidth?: number,
    minSize: number = 12
  ) => {
    const trimmed = String(text || "").trim();
    if (!trimmed) return;

    let actualSize = size;
    if (maxWidth && maxWidth > 0) {
      let textWidth = textFont.widthOfTextAtSize(trimmed, actualSize);
      while (textWidth > maxWidth && actualSize > minSize) {
        actualSize = Math.max(minSize, Math.round((actualSize - 0.5) * 10) / 10);
        textWidth = textFont.widthOfTextAtSize(trimmed, actualSize);
      }
    }

    const finalWidth = textFont.widthOfTextAtSize(trimmed, actualSize);
    page.drawText(trimmed, {
      x: centerX - finalWidth / 2,
      y,
      size: actualSize,
      font: textFont,
      color: textColor,
    });
  };

  // =====================================================================
  // 1. STUDENT INFO — A4 Portrait (595 x 842)
  // =====================================================================

  // 1. NAMA MURID (auto-shrink if > 460pt)
  drawCenter(data.participantName || "-", pageWidth / 2, 590, 24, font, rgb(0, 0, 0), 460, 13);

  // 2. NOMOR REGISTRASI / SERTIFIKAT
  if (data.certificateNumber) {
    page.drawText(String(data.certificateNumber).trim(), {
      x: 268,
      y: 551,
      size: 12,
      font,
      color: rgb(0, 0, 0),
    });
  }

  // 3. NAMA PROGRAM
  const rawProgramName = data.programName || "General Program";
  const displayProgramName =
    rawProgramName.toLowerCase() === "asrama" ? "English Camp" : rawProgramName;

  drawCenter(displayProgramName, pageWidth / 2, 495, 22, font, rgb(0, 0, 0), 440, 13);

  // =====================================================================
  // 2. SCORE TABLE
  // =====================================================================
  const colScoreCenterX = 270;
  const scoreSize = 15;

  const validParts = [
    data.pronunciationScore,
    data.vocabularyScore,
    data.fluencyScore,
  ].filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);

  const computedOverallRaw =
    typeof data.overallScore === "number" && Number.isFinite(data.overallScore) && data.overallScore > 0
      ? data.overallScore
      : validParts.length > 0
        ? validParts.reduce((a, b) => a + b, 0) / validParts.length
        : null;

  const hasAnyScore = validParts.length > 0 || computedOverallRaw !== null;

  const pronConverted = convertToCertificateScale(data.pronunciationScore, rawProgramName);
  const vocabConverted = convertToCertificateScale(data.vocabularyScore, rawProgramName);
  const fluencyConverted = convertToCertificateScale(data.fluencyScore, rawProgramName);
  const totalConverted = convertToCertificateScale(computedOverallRaw, rawProgramName);

  const pronDisplay = pronConverted.display;
  const vocabDisplay = vocabConverted.display;
  const fluencyDisplay = fluencyConverted.display;
  const totalDisplay = hasAnyScore ? totalConverted.display : "Belum Dinilai";

  drawCenter(pronDisplay, colScoreCenterX, 400, scoreSize, font);
  drawCenter(vocabDisplay, colScoreCenterX, 362, scoreSize, font);
  drawCenter(fluencyDisplay, colScoreCenterX, 325, scoreSize, font);

  // Total Score (White text inside dark badge)
  drawCenter(
    totalDisplay,
    colScoreCenterX,
    287,
    hasAnyScore ? scoreSize : 12,
    font,
    rgb(1, 1, 1)
  );

  // =====================================================================
  // 3. TANGGAL CETAK (ISSUED AT)
  // =====================================================================
  const printDate =
    String(data.issueDate || "").trim() ||
    new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date());

  page.drawText(printDate, {
    x: 286,
    y: 232.3,
    size: 12,
    font,
    color: rgb(0, 0, 0),
  });

  const pdfBytes = await pdfDoc.save();

  return {
    pdfBytes,
    pageWidth: Math.round(pageWidth * 100) / 100,
    pageHeight: Math.round(pageHeight * 100) / 100,
  };
}
