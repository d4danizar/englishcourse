import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import CertificatesClient from "./CertificatesClient";
import { aggregateStudentEvaluations } from "@/lib/certificate-scores";

const ALLOWED_ROLES = ["HEAD_TUTOR", "SUPER_ADMIN", "MANAGER", "CS"];

export default async function CertificateVerificationPage() {
  const session = await getServerSession(authOptions);
  
  if (!session?.user?.id) {
    redirect("/login");
  }

  // 🔒 STRICT GATEKEEPER
  const userRole = session.user.role as string;
  if (!ALLOWED_ROLES.includes(userRole)) {
    redirect("/tutor/dashboard");
  }

  // Fetch enrollments that have submitted a video but aren't approved yet
  const rawPending = await prisma.enrollment.findMany({
    where: {
      finalVideoLink: { not: null },
      isCertificateApproved: false,
    },
    include: {
      user: {
        select: {
          name: true,
          email: true,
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
            select: {
              fluency: true,
              pronunciation: true,
              vocabulary: true,
              session: {
                select: { date: true },
              },
            },
          },
        },
      },
    },
    orderBy: { updatedAt: "asc" },
  });

  const pendingCertificates = rawPending.map((cert) => {
    const roundHalf = (val: number | null) =>
      val !== null ? Math.round(val * 2) / 2 : null;

    const agg = aggregateStudentEvaluations({
      descriptiveEvaluations: cert.user.StudentEvaluations || [],
      attendances: cert.user.attendances || [],
      enrollmentStartDate: cert.startDate,
      enrollmentEndDate: cert.endDate,
    });

    // Prefer Weekly DescriptiveEvaluation rubric scores, falling back to Session Attendance scores
    const suggestedFluency = roundHalf(agg.evalFluency ?? agg.attFluency);
    const suggestedPronunciation = roundHalf(agg.evalPronunciation ?? agg.attPronunciation);
    const suggestedVocabulary = roundHalf(agg.evalVocabulary ?? agg.attVocabulary);

    const attComponents = [agg.attFluency, agg.attPronunciation, agg.attVocabulary].filter(
      (v): v is number => v !== null
    );
    const attAvg =
      attComponents.length > 0
        ? attComponents.reduce((a, b) => a + b, 0) / attComponents.length
        : null;

    const examAverage = roundHalf(agg.evalOverallAll5 ?? attAvg);

    return {
      id: cert.id,
      programType: cert.programType,
      finalVideoLink: cert.finalVideoLink,
      examAverage,
      suggestedScores: {
        fluency: suggestedFluency,
        pronunciation: suggestedPronunciation,
        vocabulary: suggestedVocabulary,
      },
      user: {
        name: cert.user.name,
        email: cert.user.email,
      },
    };
  });

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 animate-in fade-in">
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">🎓 Verifikasi Sertifikat</h1>
        <p className="text-slate-500 mt-1">Review tugas akhir siswa dan setujui penerbitan sertifikat.</p>
      </div>
      
      <CertificatesClient pendingCertificates={pendingCertificates as any} />
    </div>
  );
}
