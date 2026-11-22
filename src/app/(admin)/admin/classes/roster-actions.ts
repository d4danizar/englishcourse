"use server";

import { prisma } from "../../../../lib/prisma";
import { revalidatePath } from "next/cache";
import { getBranchFilter } from "@/lib/actions/branch-actions";
import {
  getTotalTopicsForSlot,
  resolveSessionTopicIndex,
  buildWeekAlignedTopicOffset,
} from "@/lib/syllabus-helpers";

type SessionPayload = {
  title: string;
  date: Date;
  timeSlot: string;
  programType: string;
  tutorId: string;
};

export async function bulkCreateSessions(payload: SessionPayload[]) {
  try {
    if (!payload || payload.length === 0) {
      return { error: "No sessions to create. Please assign at least one tutor." };
    }

    // Validate all entries have required fields
    for (const entry of payload) {
      if (!entry.title || !entry.date || !entry.timeSlot || !entry.programType || !entry.tutorId) {
        return { error: `Missing required fields in session: ${entry.timeSlot} on ${entry.date}` };
      }
    }

    const branchFilter = await getBranchFilter();

    // Sort payload chronologically so sessions within the same programType + timeSlot progress sequentially
    const sortedPayload = [...payload].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    // Group unique (programType, timeSlot) combinations to query their most recent previous session in the DB
    const slotGroups = new Map<
      string,
      { programType: string; timeSlot: string; earliestNewDate: Date }
    >();

    for (const s of sortedPayload) {
      const key = `${s.programType}||${s.timeSlot}`;
      const d = new Date(s.date);
      const existing = slotGroups.get(key);
      if (!existing || d < existing.earliestNewDate) {
        slotGroups.set(key, {
          programType: s.programType,
          timeSlot: s.timeSlot,
          earliestNewDate: d,
        });
      }
    }

    // Map of (programType||timeSlot) -> next 0-based topic index to assign
    const nextTopicIndexBySlot = new Map<string, number>();

    for (const [key, group] of slotGroups.entries()) {
      const totalTopics = getTotalTopicsForSlot(group.timeSlot, group.earliestNewDate);

      // Query the most recent previously scheduled session for this same branch, programType, and timeSlot
      const lastSession = await prisma.session.findFirst({
        where: {
          branch: branchFilter.branch,
          programType: group.programType,
          timeSlot: group.timeSlot,
          date: {
            not: null,
            lt: group.earliestNewDate,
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
        const lastTopicIdx = resolveSessionTopicIndex(lastSession);
        nextTopicIndexBySlot.set(key, (lastTopicIdx + 1) % totalTopics);
      } else {
        // Default to index 0 (Topic #1) when no previous session exists
        nextTopicIndexBySlot.set(key, 0);
      }
    }

    // Track assigned topic index per (programType||timeSlot||YYYY-MM-DD)
    // so multiple rooms on the same day & slot share the same day's topic index,
    // while the next scheduled day advances by +1 (modulo totalTopics).
    const assignedDayTopicMap = new Map<string, number>();

    const rowsToCreate = sortedPayload.map((s) => {
      const sessionDate = new Date(s.date);
      const dateStr = sessionDate.toISOString().slice(0, 10);
      const slotKey = `${s.programType}||${s.timeSlot}`;
      const daySlotKey = `${slotKey}||${dateStr}`;
      const totalTopics = getTotalTopicsForSlot(s.timeSlot, sessionDate);

      let targetTopicIdx: number;
      if (assignedDayTopicMap.has(daySlotKey)) {
        targetTopicIdx = assignedDayTopicMap.get(daySlotKey)!;
      } else {
        targetTopicIdx = nextTopicIndexBySlot.get(slotKey) ?? 0;
        assignedDayTopicMap.set(daySlotKey, targetTopicIdx);
        nextTopicIndexBySlot.set(slotKey, (targetTopicIdx + 1) % totalTopics);
      }

      const topicOffset = buildWeekAlignedTopicOffset(
        targetTopicIdx,
        sessionDate,
        totalTopics
      );

      return {
        title: s.title,
        date: sessionDate,
        timeSlot: s.timeSlot,
        programType: s.programType,
        tutorId: s.tutorId,
        branch: branchFilter.branch,
        topicOffset,
      };
    });

    await prisma.session.createMany({
      data: rowsToCreate,
    });

    revalidatePath("/admin/classes");
    revalidatePath("/tutor/dashboard");
    revalidatePath("/student/schedules");
    return { success: true, count: payload.length };
  } catch (error: any) {
    console.error("bulkCreateSessions error:", error);
    return { error: error.message || "Failed to create sessions." };
  }
}
