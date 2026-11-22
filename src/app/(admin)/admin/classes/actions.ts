"use server";

import { prisma } from "../../../../lib/prisma";
import { revalidatePath } from "next/cache";
import { getBranchFilter } from "@/lib/actions/branch-actions";
import {
  getTotalTopicsForSlot,
  resolveSessionTopicIndex,
  buildWeekAlignedTopicOffset,
} from "@/lib/syllabus-helpers";

export async function createSession(formData: FormData) {
  try {
    const title = formData.get("title") as string;
    const date = formData.get("date") as string;
    const timeSlot = formData.get("timeSlot") as string;
    const programType = formData.get("programType") as string;
    const tutorId = formData.get("tutorId") as string;
    const rawTopicOffset = formData.get("topicOffset") as string | null;

    if (!title || !date || !timeSlot || !programType || !tutorId) {
      return { error: "All fields are required: Title, Date, Time Slot, Program Type, and Tutor." };
    }

    const branchFilter = await getBranchFilter();
    const sessionDate = new Date(date);
    const totalTopics = getTotalTopicsForSlot(timeSlot, sessionDate);

    let topicOffset = 0;
    const parsedInput = rawTopicOffset ? parseInt(rawTopicOffset, 10) : NaN;

    if (!isNaN(parsedInput) && parsedInput > 1) {
      // Admin explicitly specified "Mulai dari Topik Ke-N" (1-based)
      topicOffset = buildWeekAlignedTopicOffset(parsedInput - 1, sessionDate, totalTopics);
    } else {
      // Auto-continue from the most recent previous session for this branch + programType + timeSlot
      const lastSession = await prisma.session.findFirst({
        where: {
          branch: branchFilter.branch,
          programType,
          timeSlot,
          date: {
            not: null,
            lt: sessionDate,
          },
        },
        orderBy: { date: "desc" },
        select: {
          date: true,
          timeSlot: true,
          topicOffset: true,
          title: true,
        },
      });

      if (lastSession) {
        const lastIdx = resolveSessionTopicIndex(lastSession);
        const nextIdx = (lastIdx + 1) % totalTopics;
        topicOffset = buildWeekAlignedTopicOffset(nextIdx, sessionDate, totalTopics);
      } else {
        topicOffset = buildWeekAlignedTopicOffset(0, sessionDate, totalTopics);
      }
    }

    await prisma.session.create({
      data: {
        title,
        date: sessionDate,
        timeSlot,
        programType,
        tutorId,
        branch: branchFilter.branch,
        topicOffset,
      },
    });

    revalidatePath("/admin/classes");
    return { success: true };
  } catch (error: any) {
    return { error: error.message || "Failed to create session." };
  }
}

export async function deleteSession(sessionId: string) {
  try {
    // Attendance records will cascade delete due to onDelete: Cascade in schema
    await prisma.session.delete({
      where: { id: sessionId },
    });

    revalidatePath("/admin/classes");
    return { success: true };
  } catch (error: any) {
    return { error: error.message || "Failed to delete session." };
  }
}

export async function updateSession(formData: FormData) {
  try {
    const sessionId = formData.get("sessionId") as string;
    const title = formData.get("title") as string;
    const date = formData.get("date") as string;
    const timeSlot = formData.get("timeSlot") as string;
    const programType = formData.get("programType") as string;
    const tutorId = formData.get("tutorId") as string;
    const topicOffsetRaw = formData.get("topicOffset");

    if (!sessionId) return { error: "Session ID is required." };

    const existingSession = await prisma.session.findUnique({
      where: { id: sessionId },
    });

    if (!existingSession) {
      return { error: "Session not found." };
    }

    const effectiveDate = date ? new Date(date) : existingSession.date;
    const effectiveTimeSlot = timeSlot || existingSession.timeSlot || "08:00 - 09:30";
    const effectiveProgramType = programType || existingSession.programType;
    const effectiveBranch = existingSession.branch;

    const data: Record<string, unknown> = {};
    if (title) data.title = title;
    if (date) data.date = effectiveDate;
    if (timeSlot) data.timeSlot = effectiveTimeSlot;
    if (programType) data.programType = effectiveProgramType;
    if (tutorId) data.tutorId = tutorId;

    if (topicOffsetRaw !== null && effectiveDate) {
      const parsedOffset = parseInt(topicOffsetRaw as string, 10) || 0;
      data.topicOffset = parsedOffset;

      const totalTopics = getTotalTopicsForSlot(effectiveTimeSlot, effectiveDate);

      // Determine the 0-based targetTopicIndex for the edited session
      const targetTopicIndex = resolveSessionTopicIndex({
        timeSlot: effectiveTimeSlot,
        topicOffset: parsedOffset,
        date: effectiveDate,
        title: title || existingSession.title,
      });

      const editedDateStr = effectiveDate.toISOString().slice(0, 10);
      const startOfEditedDay = new Date(`${editedDateStr}T00:00:00.000Z`);

      // Find all sessions in the same branch, programType, and timeSlot on or after the edited date
      const subsequentSessions = await prisma.session.findMany({
        where: {
          branch: effectiveBranch,
          programType: effectiveProgramType,
          timeSlot: effectiveTimeSlot,
          date: {
            not: null,
            gte: startOfEditedDay,
          },
        },
        orderBy: { date: "asc" },
        select: {
          id: true,
          date: true,
        },
      });

      // Collect unique calendar dates (YYYY-MM-DD) in chronological order starting from editedDateStr
      const uniqueDates: string[] = [];
      const seenDates = new Set<string>();

      // Ensure the edited session's date is always the first date in the sequence
      seenDates.add(editedDateStr);
      uniqueDates.push(editedDateStr);

      for (const s of subsequentSessions) {
        if (!s.date) continue;
        const dStr = new Date(s.date).toISOString().slice(0, 10);
        if (dStr < editedDateStr) continue;
        if (!seenDates.has(dStr)) {
          seenDates.add(dStr);
          uniqueDates.push(dStr);
        }
      }

      uniqueDates.sort();

      // Map each unique date -> assigned topic index (+1 modulo totalTopics per subsequent date)
      const topicIndexByDate = new Map<string, number>();
      uniqueDates.forEach((dStr, idx) => {
        topicIndexByDate.set(dStr, (targetTopicIndex + idx) % totalTopics);
      });

      // Build atomic transaction updates for the edited session and all subsequent sessions in the track
      const txOperations = [];

      // 1. Update the edited session itself
      const alignedEditedOffset = buildWeekAlignedTopicOffset(
        targetTopicIndex,
        effectiveDate,
        totalTopics
      );
      data.topicOffset = alignedEditedOffset;

      txOperations.push(
        prisma.session.update({
          where: { id: sessionId },
          data,
        })
      );

      // 2. Cascade topicOffset to all other sessions in the same track on or after editedDateStr
      for (const s of subsequentSessions) {
        if (s.id === sessionId || !s.date) continue;
        const sDate = new Date(s.date);
        const dStr = sDate.toISOString().slice(0, 10);
        if (dStr < editedDateStr) continue;

        const assignedTopicIndex = topicIndexByDate.get(dStr) ?? targetTopicIndex;
        const alignedOffset = buildWeekAlignedTopicOffset(
          assignedTopicIndex,
          sDate,
          totalTopics
        );

        txOperations.push(
          prisma.session.update({
            where: { id: s.id },
            data: { topicOffset: alignedOffset },
          })
        );
      }

      await prisma.$transaction(txOperations);
    } else {
      await prisma.session.update({
        where: { id: sessionId },
        data,
      });
    }

    revalidatePath("/admin/classes");
    revalidatePath("/tutor/dashboard");
    revalidatePath("/tutor/schedules");
    revalidatePath("/student/dashboard");
    revalidatePath("/student/schedules");
    return { success: true };
  } catch (error: any) {
    return { error: error.message || "Failed to update session." };
  }
}

export async function createIndependentClass(data: {
  name: string;
  program: string;
  tutorId: string;
  studentIds: string[]; // Array of selected student IDs
  totalSessions: number;
}) {
  try {
    const branchFilter = await getBranchFilter();

    await prisma.$transaction(async (tx) => {
      // 1. Create the ClassGroup (Wadah Induk)
      const newClass = await tx.classGroup.create({
        data: {
          name: data.name,
          program: data.program,
          classType: "INDEPENDENT",
          totalSessions: data.totalSessions,
          branch: branchFilter.branch,
          students: {
            connect: data.studentIds.map(id => ({ id }))
          }
        }
      });

      // 2. Loop to create 'totalSessions' empty/TBD Sessions (Slot Kosong)
      for (let i = 1; i <= data.totalSessions; i++) {
        await tx.session.create({
          data: {
            title: `Pertemuan ${i}`,
            programType: data.program,
            tutorId: data.tutorId,
            classGroupId: newClass.id,
            branch: branchFilter.branch,
            date: null,     // TBD Slot
            timeSlot: null, // TBD Slot
            assignedStudents: {
              connect: data.studentIds.map(id => ({ id }))
            }
          }
        });
      }
    });

    revalidatePath("/admin/classes");
    return { success: true };
  } catch (error: any) {
    console.error("Error creating independent class:", error);
    return { error: error.message || "Failed to create independent class." };
  }
}

export async function updateSessionSchedule(data: {
  sessionId: string;
  date: string;
  timeSlot: string; // e.g., "14:00 - 15:30"
}) {
  try {
    await prisma.session.update({
      where: { id: data.sessionId },
      data: {
        date: new Date(data.date),
        timeSlot: data.timeSlot
      }
    });
    
    revalidatePath("/admin/classes");
    return { success: true };
  } catch (error: any) {
    console.error("Error updating session:", error);
    return { error: error.message || "Failed to update session." };
  }
}
