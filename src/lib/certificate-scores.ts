/**
 * Shared E-Certificate Score Aggregation & Scale Conversion Utility.
 *
 * Resolves real evaluation scores for a student/enrollment with clear priority:
 *   1. Explicitly verified Certificate component scores (fluencyScore, pronunciationScore, vocabularyScore)
 *   2. Weekly DescriptiveEvaluation rubric scores (speakingScore -> fluency, pronunciationScore, vocabularyScore)
 *   3. Session Attendance evaluation scores (fluency, pronunciation, vocabulary)
 *
 * Converts raw scores proportionally without coarse integer-rounding buckets
 * (previously Math.round() + switch(4)->7 crushed all 3.5–4.49 scores to 7).
 */

export interface DescriptiveEvalLike {
  listeningScore?: number | null;
  speakingScore?: number | null;
  readingScore?: number | null;
  pronunciationScore?: number | null;
  vocabularyScore?: number | null;
}

export interface AttendanceEvalLike {
  fluency?: number | null;
  pronunciation?: number | null;
  vocabulary?: number | null;
  session?: {
    date?: Date | string | null;
  } | null;
}

export interface ResolvedComponentScores {
  fluency: number | null;
  pronunciation: number | null;
  vocabulary: number | null;
  overallRaw: number | null;
  hasAnyScore: boolean;
}

export interface ConvertedCertificateScore {
  /** Converted score (0-10 for standard programs, 0-100 for EFK/EFT) or null if unevaluated. */
  score: number | null;
  /** Letter grade (A-E) or "-" if unevaluated. */
  grade: string;
  /** Formatted string ready for PDF/UI display, e.g. "8,5 / A" or "-". */
  display: string;
}

export function formatScoreId(score: number): string {
  const rounded = Math.round(score * 10) / 10;
  return Number.isInteger(rounded)
    ? rounded.toString()
    : rounded.toFixed(1).replace(".", ",");
}

export function isExamScaleProgram(programName?: string | null): boolean {
  const prog = String(programName || "").toUpperCase();
  return prog.includes("EFK") || prog.includes("EFT");
}

function avgPositive(values: Array<number | null | undefined>): number | null {
  const valid = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
  );
  if (valid.length === 0) return null;
  return valid.reduce((sum, v) => sum + v, 0) / valid.length;
}

/**
 * Computes component averages (raw scale) from DescriptiveEvaluations and Attendances.
 * When enrollment startDate/endDate are provided, prefers attendance records within that window,
 * falling back to all student attendances if none match the date window.
 */
export function aggregateStudentEvaluations(options: {
  descriptiveEvaluations?: DescriptiveEvalLike[];
  attendances?: AttendanceEvalLike[];
  enrollmentStartDate?: Date | string | null;
  enrollmentEndDate?: Date | string | null;
}): {
  evalFluency: number | null;
  evalPronunciation: number | null;
  evalVocabulary: number | null;
  evalOverallAll5: number | null;
  attFluency: number | null;
  attPronunciation: number | null;
  attVocabulary: number | null;
} {
  const evals = options.descriptiveEvaluations || [];
  const allAtts = options.attendances || [];

  // 1. Aggregate DescriptiveEvaluations (Weekly Rubric)
  const evalFluency = avgPositive(evals.map((e) => e.speakingScore));
  const evalPronunciation = avgPositive(evals.map((e) => e.pronunciationScore));
  const evalVocabulary = avgPositive(evals.map((e) => e.vocabularyScore));

  const all5Values: number[] = [];
  for (const e of evals) {
    for (const v of [
      e.listeningScore,
      e.speakingScore,
      e.readingScore,
      e.pronunciationScore,
      e.vocabularyScore,
    ]) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        all5Values.push(v);
      }
    }
  }
  const evalOverallAll5 =
    all5Values.length > 0
      ? all5Values.reduce((s, v) => s + v, 0) / all5Values.length
      : null;

  // 2. Aggregate Attendance Evaluations (prefer enrollment date window if available)
  let scopedAtts = allAtts;
  if (options.enrollmentStartDate) {
    const startMs = new Date(options.enrollmentStartDate).getTime() - 24 * 60 * 60 * 1000;
    const endMs = options.enrollmentEndDate
      ? new Date(options.enrollmentEndDate).getTime() + 7 * 24 * 60 * 60 * 1000
      : Number.POSITIVE_INFINITY;

    const inWindow = allAtts.filter((a) => {
      if (!a.session?.date) return false;
      const t = new Date(a.session.date).getTime();
      return t >= startMs && t <= endMs;
    });

    const hasScoredInWindow = inWindow.some(
      (a) =>
        (a.fluency && a.fluency > 0) ||
        (a.pronunciation && a.pronunciation > 0) ||
        (a.vocabulary && a.vocabulary > 0)
    );
    if (hasScoredInWindow) {
      scopedAtts = inWindow;
    }
  }

  // Track each metric independently so unscored null fields never drag down another metric
  const attFluency = avgPositive(scopedAtts.map((a) => a.fluency));
  const attPronunciation = avgPositive(scopedAtts.map((a) => a.pronunciation));
  const attVocabulary = avgPositive(scopedAtts.map((a) => a.vocabulary));

  return {
    evalFluency,
    evalPronunciation,
    evalVocabulary,
    evalOverallAll5,
    attFluency,
    attPronunciation,
    attVocabulary,
  };
}

/**
 * Resolves the authoritative raw component scores for a certificate/student.
 * Priority per component:
 *   1. Verified Certificate score (> 0)
 *   2. DescriptiveEvaluation average (> 0)
 *   3. Attendance evaluation average (> 0)
 * Returns null for any component with no real evaluation (never invents a fake score).
 */
export function resolveCertificateRawScores(options: {
  certificate?: {
    fluencyScore?: number | null;
    pronunciationScore?: number | null;
    vocabularyScore?: number | null;
    finalScore?: number | null;
  } | null;
  legacyCertificateScore?: number | null;
  descriptiveEvaluations?: DescriptiveEvalLike[];
  attendances?: AttendanceEvalLike[];
  enrollmentStartDate?: Date | string | null;
  enrollmentEndDate?: Date | string | null;
}): ResolvedComponentScores {
  const agg = aggregateStudentEvaluations({
    descriptiveEvaluations: options.descriptiveEvaluations,
    attendances: options.attendances,
    enrollmentStartDate: options.enrollmentStartDate,
    enrollmentEndDate: options.enrollmentEndDate,
  });

  const pickPositive = (...vals: Array<number | null | undefined>): number | null => {
    for (const v of vals) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        return v;
      }
    }
    return null;
  };

  const fluency = pickPositive(
    options.certificate?.fluencyScore,
    agg.evalFluency,
    agg.attFluency
  );
  const pronunciation = pickPositive(
    options.certificate?.pronunciationScore,
    agg.evalPronunciation,
    agg.attPronunciation
  );
  const vocabulary = pickPositive(
    options.certificate?.vocabularyScore,
    agg.evalVocabulary,
    agg.attVocabulary
  );

  // Compute overall from real component scores if available; otherwise fall back to
  // verified finalScore, legacy enrollment certificateScore, or 5-aspect rubric average.
  const componentAvg = avgPositive([fluency, pronunciation, vocabulary]);
  const overallRaw = pickPositive(
    componentAvg,
    options.certificate?.finalScore,
    options.legacyCertificateScore,
    agg.evalOverallAll5
  );

  const hasAnyScore =
    fluency !== null ||
    pronunciation !== null ||
    vocabulary !== null ||
    overallRaw !== null;

  return {
    fluency,
    pronunciation,
    vocabulary,
    overallRaw,
    hasAnyScore,
  };
}

/**
 * Converts a raw score to the Certificate display scale and grade.
 *
 * Standard programs (0–10 scale on PDF certificate):
 *   - Raw 1–5 scale  → multiplied by 2 proportionally (e.g., 4.0 -> 8, 4.5 -> 9, 3.5 -> 7, 4.2 -> 8.4)
 *   - Raw 5–10 scale → preserved as-is (rounded to 1 decimal)
 *   - Raw >10 scale  → divided by 10 (rounded to 1 decimal)
 *   - Grade: >=8 A, >=6 B, >=4 C, >=2 D, <2 E
 *
 * Exam programs (EFK / EFT, 0–100 scale on PDF certificate):
 *   - Raw 1–5 scale  → multiplied by 20 proportionally (e.g., 4.0 -> 80, 4.5 -> 90)
 *   - Raw 5–10 scale → multiplied by 10
 *   - Raw >10 scale  → preserved as-is (rounded to nearest integer)
 *   - Grade: >=90 A, >=80 B, >=70 C, >=60 D, <60 E
 */
export function convertToCertificateScale(
  rawScore: number | null | undefined,
  programName?: string | null
): ConvertedCertificateScore {
  if (rawScore === null || rawScore === undefined || !Number.isFinite(rawScore) || rawScore <= 0) {
    return { score: null, grade: "-", display: "-" };
  }

  if (isExamScaleProgram(programName)) {
    let score100: number;
    if (rawScore <= 5) {
      score100 = Math.round(rawScore * 20);
    } else if (rawScore <= 10) {
      score100 = Math.round(rawScore * 10);
    } else {
      score100 = Math.round(Math.min(100, rawScore));
    }

    let grade = "E";
    if (score100 >= 90) grade = "A";
    else if (score100 >= 80) grade = "B";
    else if (score100 >= 70) grade = "C";
    else if (score100 >= 60) grade = "D";

    return {
      score: score100,
      grade,
      display: `${formatScoreId(score100)} / ${grade}`,
    };
  }

  // Standard 0–10 scale
  let score10: number;
  if (rawScore <= 5) {
    score10 = Math.round(rawScore * 2 * 10) / 10;
  } else if (rawScore <= 10) {
    score10 = Math.round(rawScore * 10) / 10;
  } else {
    score10 = Math.round((rawScore / 10) * 10) / 10;
  }
  score10 = Math.min(10, score10);

  let grade = "E";
  if (score10 >= 8) grade = "A";
  else if (score10 >= 6) grade = "B";
  else if (score10 >= 4) grade = "C";
  else if (score10 >= 2) grade = "D";

  return {
    score: score10,
    grade,
    display: `${formatScoreId(score10)} / ${grade}`,
  };
}
