/**
 * Pure client-safe layout types, defaults, and merge helper for the
 * Participation Certificate (Tanpa Nilai) template (Canvas: 567 x 765 pt).
 *
 * IMPORTANT: Keep this file 100% free of Node.js built-ins (fs, path) and pdf-lib
 * so Client Components can safely import it without polluting the browser bundle.
 */

export type ParticipationFieldKey =
  | "programTitle"
  | "participantName"
  | "certificateNumber"
  | "programDetail"
  | "eventDate"
  | "issueDate";

export type TextAlign = "left" | "center" | "right";
export type FontWeight = "regular" | "bold";

export interface FieldLayoutConfig {
  x: number;
  y: number;
  fontSize: number;
  align: TextAlign;
  weight: FontWeight;
  maxWidth?: number;
  minFontSize?: number;
}

export type ParticipationLayout = Record<ParticipationFieldKey, FieldLayoutConfig>;

export type ParticipationLayoutOverrides = Partial<
  Record<ParticipationFieldKey, Partial<FieldLayoutConfig>>
>;

export interface ParticipationCertificateData {
  programTitle: string;
  participantName: string;
  certificateNumber: string;
  programDetail: string;
  eventDate: string;
  issueDate: string;
}

/**
 * Default coordinate map calibrated for the 1-page Participation Certificate template
 * (Canvas: 567 x 765 pt — Portrait).
 * Origin (0, 0) is bottom-left in PDF points.
 */
export const PARTICIPATION_LAYOUT: ParticipationLayout = {
  programTitle: {
    x: 284,
    y: 529,
    fontSize: 18,
    align: "center",
    weight: "bold",
    maxWidth: 440,
    minFontSize: 12,
  },
  participantName: {
    x: 284,
    y: 458,
    fontSize: 24,
    align: "center",
    weight: "bold",
    maxWidth: 430,
    minFontSize: 12,
  },
  certificateNumber: {
    x: 276,
    y: 419,
    fontSize: 13,
    align: "left",
    weight: "bold",
    maxWidth: 230,
    minFontSize: 9,
  },
  programDetail: {
    x: 284,
    y: 357,
    fontSize: 16,
    align: "center",
    weight: "bold",
    maxWidth: 440,
    minFontSize: 11,
  },
  eventDate: {
    x: 284,
    y: 294,
    fontSize: 14,
    align: "center",
    weight: "bold",
    maxWidth: 420,
    minFontSize: 10,
  },
  issueDate: {
    x: 263,
    y: 210,
    fontSize: 12,
    align: "center",
    weight: "regular",
    maxWidth: 320,
    minFontSize: 9,
  },
};

export function mergeParticipationLayout(
  overrides?: ParticipationLayoutOverrides
): ParticipationLayout {
  const merged = {} as ParticipationLayout;
  (Object.keys(PARTICIPATION_LAYOUT) as ParticipationFieldKey[]).forEach((key) => {
    const base = PARTICIPATION_LAYOUT[key];
    const patch = overrides?.[key];
    merged[key] = {
      ...base,
      ...(patch || {}),
      x: typeof patch?.x === "number" && Number.isFinite(patch.x) ? patch.x : base.x,
      y: typeof patch?.y === "number" && Number.isFinite(patch.y) ? patch.y : base.y,
      fontSize:
        typeof patch?.fontSize === "number" &&
        Number.isFinite(patch.fontSize) &&
        patch.fontSize > 0
          ? patch.fontSize
          : base.fontSize,
    };
  });
  return merged;
}
