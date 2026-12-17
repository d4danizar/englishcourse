import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import fs from "fs";
import path from "path";
import {
  mergeParticipationLayout,
  type FieldLayoutConfig,
  type ParticipationCertificateData,
  type ParticipationLayout,
  type ParticipationLayoutOverrides,
} from "./participation-certificate-layout";

export {
  PARTICIPATION_LAYOUT,
  mergeParticipationLayout,
  type ParticipationFieldKey,
  type TextAlign,
  type FontWeight,
  type FieldLayoutConfig,
  type ParticipationLayout,
  type ParticipationLayoutOverrides,
  type ParticipationCertificateData,
} from "./participation-certificate-layout";

const TEMPLATE_CANDIDATES = [
  "sertif-keikutsertaan.pdf",
  "sertif kosongan_Tanpa Nilai.pdf",
];

// Lightweight module-level cache for fonts (stateless & fast for bulk generation)
let cachedRegularFontBytes: Buffer | null = null;
let cachedBoldFontBytes: Buffer | null = null;

function resolveTemplatePath(): { fullPath: string; fileName: string } {
  const templatesDir = path.join(process.cwd(), "public", "templates");
  for (const fileName of TEMPLATE_CANDIDATES) {
    const candidate = path.join(templatesDir, fileName);
    if (fs.existsSync(candidate)) {
      return { fullPath: candidate, fileName };
    }
  }
  throw new Error(
    `Template sertifikat keikutsertaan tidak ditemukan di public/templates/ (dicari: ${TEMPLATE_CANDIDATES.join(", ")}).`
  );
}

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

export async function getParticipationTemplateMeta(): Promise<{
  pageWidth: number;
  pageHeight: number;
  templateFile: string;
}> {
  const { fullPath, fileName } = resolveTemplatePath();
  const templateBytes = fs.readFileSync(fullPath);
  const pdfDoc = await PDFDocument.load(templateBytes);
  const page = pdfDoc.getPages()[0];
  const { width, height } = page.getSize();
  return {
    pageWidth: Math.round(width * 100) / 100,
    pageHeight: Math.round(height * 100) / 100,
    templateFile: fileName,
  };
}

/**
 * Stateless PDF renderer for the Participation Certificate (Tanpa Nilai).
 * Supports coordinate overrides for calibration and automatic font shrinking for long strings.
 */
export async function generateParticipationCertificatePdf(
  data: ParticipationCertificateData,
  layoutOverrides?: ParticipationLayoutOverrides
): Promise<{
  pdfBytes: Uint8Array;
  pageWidth: number;
  pageHeight: number;
  templateFile: string;
  resolvedLayout: ParticipationLayout;
}> {
  const { fullPath, fileName } = resolveTemplatePath();
  const templateBytes = fs.readFileSync(fullPath);
  const pdfDoc = await PDFDocument.load(templateBytes);

  pdfDoc.registerFontkit(fontkit);

  const { regular: regularFontBytes, bold: boldFontBytes } = loadFontBytes();
  const regularFont = await pdfDoc.embedFont(regularFontBytes);
  const boldFont = await pdfDoc.embedFont(boldFontBytes);

  const page = pdfDoc.getPages()[0];
  const { width: pageWidth, height: pageHeight } = page.getSize();
  const resolvedLayout = mergeParticipationLayout(layoutOverrides);

  // Harmonized palette matching the warm gold/navy template
  const DEEP_NAVY = rgb(27 / 255, 54 / 255, 93 / 255);       // #1B365D
  const WARM_ESPRESSO = rgb(61 / 255, 49 / 255, 42 / 255);   // #3D312A
  const MUTED_GOLD = rgb(166 / 255, 131 / 255, 68 / 255);    // #A68344

  const drawField = (
    text: string,
    cfg: FieldLayoutConfig,
    color: ReturnType<typeof rgb>,
    options?: { underline?: boolean }
  ) => {
    const trimmed = String(text || "").trim();
    if (!trimmed) return;

    const activeFont = cfg.weight === "bold" ? boldFont : regularFont;
    let size = cfg.fontSize;
    const minSize = cfg.minFontSize ?? 9;
    const maxWidth = cfg.maxWidth;

    // Auto-shrink font size proportionally if text exceeds maxWidth
    if (maxWidth && maxWidth > 0) {
      let textWidth = activeFont.widthOfTextAtSize(trimmed, size);
      while (textWidth > maxWidth && size > minSize) {
        size = Math.max(minSize, Math.round((size - 0.5) * 10) / 10);
        textWidth = activeFont.widthOfTextAtSize(trimmed, size);
      }
    }

    const finalWidth = activeFont.widthOfTextAtSize(trimmed, size);
    let drawX = cfg.x;
    if (cfg.align === "center") {
      drawX = cfg.x - finalWidth / 2;
    } else if (cfg.align === "right") {
      drawX = cfg.x - finalWidth;
    }

    page.drawText(trimmed, {
      x: drawX,
      y: cfg.y,
      size,
      font: activeFont,
      color,
    });

    if (options?.underline) {
      const paddedWidth = finalWidth + 24; // 12pt padding left + 12pt padding right
      const lineWidth =
        maxWidth && maxWidth > 0 ? Math.min(paddedWidth, maxWidth) : paddedWidth;
      const lineY = cfg.y - 5.5;

      let startX = drawX;
      if (cfg.align === "center") {
        startX = cfg.x - lineWidth / 2;
      } else if (cfg.align === "right") {
        startX = cfg.x - lineWidth;
      }

      page.drawLine({
        start: { x: startX, y: lineY },
        end: { x: startX + lineWidth, y: lineY },
        thickness: 1.5,
        color: MUTED_GOLD,
      });
    }
  };

  drawField(data.programTitle, resolvedLayout.programTitle, DEEP_NAVY);
  drawField(data.participantName, resolvedLayout.participantName, DEEP_NAVY, {
    underline: true,
  });
  drawField(data.certificateNumber, resolvedLayout.certificateNumber, WARM_ESPRESSO);
  drawField(data.programDetail, resolvedLayout.programDetail, WARM_ESPRESSO);
  drawField(data.eventDate, resolvedLayout.eventDate, WARM_ESPRESSO);
  drawField(data.issueDate, resolvedLayout.issueDate, WARM_ESPRESSO);

  const pdfBytes = await pdfDoc.save();

  return {
    pdfBytes,
    pageWidth: Math.round(pageWidth * 100) / 100,
    pageHeight: Math.round(pageHeight * 100) / 100,
    templateFile: fileName,
    resolvedLayout,
  };
}
