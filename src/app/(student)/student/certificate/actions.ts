"use server";

import { prisma } from "../../../../lib/prisma";
import {
  resolveCertificateRawScores,
  convertToCertificateScale,
} from "@/lib/certificate-scores";

export async function generateCertificateData(studentId: string) {
  // 1. Fetch Student Data with latest enrollment + certificate + evaluations
  const rawStudent = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      name: true,
      branch: true,
      enrollments: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          programType: true,
          startDate: true,
          endDate: true,
          certificateScore: true,
          isCertificateApproved: true,
          certificate: {
            select: {
              certificateNumber: true,
              fluencyScore: true,
              pronunciationScore: true,
              vocabularyScore: true,
              finalScore: true,
            },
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
      attendances: {
        where: { status: "PRESENT" },
        include: {
          session: {
            select: { date: true, programType: true },
          },
        },
      },
    },
  });

  if (!rawStudent) {
    throw new Error("Student not found");
  }

  const latestEnrollment = rawStudent.enrollments?.[0] || null;
  const student = {
    id: rawStudent.id,
    name: rawStudent.name,
    branch: rawStudent.branch,
    activeProgram: latestEnrollment?.programType || null,
    startDate: latestEnrollment?.startDate || null,
    endDate: latestEnrollment?.endDate || null,
  };

  // Determine eligibility (program ended OR certificate explicitly approved)
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let isEligible = Boolean(latestEnrollment?.isCertificateApproved);
  if (!isEligible && student.endDate) {
    const end = new Date(student.endDate);
    end.setHours(0, 0, 0, 0);
    isEligible = today > end;
  }

  // 2. Resolve real scores across Certificate -> DescriptiveEvaluation -> Attendance
  const resolved = resolveCertificateRawScores({
    certificate: latestEnrollment?.certificate || null,
    legacyCertificateScore: latestEnrollment?.certificateScore ?? null,
    descriptiveEvaluations: rawStudent.StudentEvaluations,
    attendances: rawStudent.attendances,
    enrollmentStartDate: student.startDate,
    enrollmentEndDate: student.endDate,
  });

  const overallConverted = convertToCertificateScale(
    resolved.overallRaw,
    student.activeProgram
  );

  return {
    student: {
      id: student.id,
      name: student.name,
      branch: student.branch,
      activeProgram: student.activeProgram,
      startDate: student.startDate,
      endDate: student.endDate,
    },
    scores: {
      fluency: resolved.fluency !== null ? Number(resolved.fluency.toFixed(1)) : null,
      pronunciation:
        resolved.pronunciation !== null ? Number(resolved.pronunciation.toFixed(1)) : null,
      vocabulary:
        resolved.vocabulary !== null ? Number(resolved.vocabulary.toFixed(1)) : null,
      overall: overallConverted.score,
      predicate: overallConverted.grade,
      hasAnyScore: resolved.hasAnyScore,
    },
    isEligible,
  };
}