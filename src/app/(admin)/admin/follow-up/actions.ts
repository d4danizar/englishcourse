"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export type LeadTemperatureOption =
  | "Cold"
  | "Warm"
  | "Hot"
  | "Closing"
  | "Tidak Berminat"
  | "Stop Kontak";

export type RevenueCategoryOption =
  | "CS - New"
  | "CRM - Recovery"
  | "CRM - Retention"
  | "Repeat Order";

const CLOSED_TEMPERATURES = ["Closing", "Tidak Berminat", "Stop Kontak"];

async function resolveNikenPic(): Promise<{ id: string | null; name: string }> {
  const nikenUser = await prisma.user.findFirst({
    where: {
      name: {
        contains: "Niken",
        mode: "insensitive",
      },
    },
    select: { id: true, name: true },
  });

  if (nikenUser) {
    return { id: nikenUser.id, name: nikenUser.name };
  }
  return { id: null, name: "Miss Niken" };
}

export async function getLeadsByMonth(year: number, month: number) {
  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59);

  return await prisma.lead.findMany({
    where: {
      createdAt: {
        gte: startDate,
        lte: endDate,
      },
    },
    include: {
      assignee: {
        select: { id: true, name: true },
      },
    },
    orderBy: [{ nextFollowUpAt: "asc" }, { createdAt: "desc" }],
  });
}

export async function getStaffListForFollowUp() {
  return await prisma.user.findMany({
    where: {
      role: {
        in: ["CS", "SUPER_ADMIN", "MANAGER", "MARKETING"],
      },
    },
    select: {
      id: true,
      name: true,
      role: true,
      branch: true,
    },
    orderBy: { name: "asc" },
  });
}

/**
 * Toggles a Follow-Up step (1 to 8) on a Lead.
 * Implements automatic handover to Ms. Niken after FU 3 unless the lead is "Hot" or closed.
 */
export async function toggleFollowUpStep(leadId: string, step: number) {
  if (step < 1 || step > 8) {
    return { error: "Invalid follow-up step (must be 1–8)." };
  }

  const session = await getServerSession(authOptions);
  const currentUserName = session?.user?.name || "CS Staff";
  const currentUserId = session?.user?.id || null;

  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
  });

  if (!lead) {
    return { error: "Lead tidak ditemukan." };
  }

  const fieldName = `fu${step}At` as
    | "fu1At"
    | "fu2At"
    | "fu3At"
    | "fu4At"
    | "fu5At"
    | "fu6At"
    | "fu7At"
    | "fu8At";

  const currentVal = lead[fieldName];
  const newVal = currentVal ? null : new Date();

  const updateData: Record<string, any> = {
    [fieldName]: newVal,
  };

  // Auto-fill initialPic on first CS follow-up if not yet set
  if (newVal && step <= 3 && !lead.initialPicName) {
    updateData.initialPicId = currentUserId;
    updateData.initialPicName = currentUserName;
    if (!lead.currentPicName) {
      updateData.currentPicId = currentUserId;
      updateData.currentPicName = currentUserName;
    }
  }

  // Compute highest completed stage after this toggle
  const tempSteps: Record<number, Date | null> = {
    1: lead.fu1At,
    2: lead.fu2At,
    3: lead.fu3At,
    4: lead.fu4At,
    5: lead.fu5At,
    6: lead.fu6At,
    7: lead.fu7At,
    8: lead.fu8At,
    [step]: newVal,
  };

  let highestStage = 0;
  for (let s = 1; s <= 8; s++) {
    if (tempSteps[s]) highestStage = s;
  }
  updateData.currentStage = highestStage;

  const currentTemp = lead.leadTemperature || "Cold";
  const isHotOrClosed =
    currentTemp === "Hot" || CLOSED_TEMPERATURES.includes(currentTemp);

  // Automatic Handover to Ms. Niken when FU 3 is checked (and lead is NOT Hot / Closed)
  let autoHandedOver = false;
  if (step === 3 && newVal !== null && !isHotOrClosed && !lead.handoverAt) {
    const niken = await resolveNikenPic();
    updateData.currentPicId = niken.id;
    updateData.currentPicName = niken.name;
    updateData.handoverAt = new Date();
    updateData.status = "CRM_FOLLOW_UP";
    autoHandedOver = true;
  } else if (newVal !== null && step >= 4) {
    // If CRM checks FU 4-8 directly, ensure handoverAt & CRM PIC are set
    if (!lead.handoverAt) {
      const niken = await resolveNikenPic();
      updateData.currentPicId = niken.id;
      updateData.currentPicName = niken.name;
      updateData.handoverAt = new Date();
    }
    if (!CLOSED_TEMPERATURES.includes(currentTemp)) {
      updateData.status = "CRM_FOLLOW_UP";
    }
  } else if (newVal !== null && step <= 3 && !lead.handoverAt && !CLOSED_TEMPERATURES.includes(currentTemp)) {
    updateData.status = "CS_FOLLOW_UP";
  }

  const updated = await prisma.lead.update({
    where: { id: leadId },
    data: updateData,
  });

  revalidatePath("/admin/follow-up");
  return {
    success: true,
    lead: updated,
    autoHandedOver,
  };
}

/**
 * Updates a lead's temperature/status on the row dropdown.
 * Auto-suggests revenueCategory when changed to "Closing", and triggers auto-handover
 * if FU 3 was already completed and temperature drops from "Hot" to "Cold"/"Warm".
 */
export async function updateLeadTemperature(
  leadId: string,
  newTemperature: LeadTemperatureOption
) {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
  });

  if (!lead) return { error: "Lead tidak ditemukan." };

  const usedCrmSteps = !!(
    lead.handoverAt ||
    lead.fu4At ||
    lead.fu5At ||
    lead.fu6At ||
    lead.fu7At ||
    lead.fu8At
  );

  const updateData: Record<string, any> = {
    leadTemperature: newTemperature,
  };

  if (newTemperature === "Closing") {
    updateData.status = "CLOSED_WON";
    updateData.nextFollowUpAt = null;
    updateData.nextReminderDate = null;
    if (!lead.revenueCategory) {
      updateData.revenueCategory = usedCrmSteps ? "CRM - Recovery" : "CS - New";
    }
  } else if (newTemperature === "Tidak Berminat" || newTemperature === "Stop Kontak") {
    updateData.status = "CLOSED_LOST";
    updateData.nextFollowUpAt = null;
    updateData.nextReminderDate = null;
  } else {
    // Active lead: Cold, Warm, or Hot
    // If FU 3 is already checked and lead is no longer Hot, auto-handover if not yet handed over
    if ((newTemperature === "Cold" || newTemperature === "Warm") && lead.fu3At && !lead.handoverAt) {
      const niken = await resolveNikenPic();
      updateData.currentPicId = niken.id;
      updateData.currentPicName = niken.name;
      updateData.handoverAt = new Date();
      updateData.status = "CRM_FOLLOW_UP";
    } else {
      updateData.status = lead.handoverAt ? "CRM_FOLLOW_UP" : "CS_FOLLOW_UP";
    }
  }

  const updated = await prisma.lead.update({
    where: { id: leadId },
    data: updateData,
  });

  revalidatePath("/admin/follow-up");
  return { success: true, lead: updated };
}

/**
 * Manual override for SUPER_ADMIN / MANAGER to hand over a Hot lead (or any CS lead) to CRM (Ms. Niken).
 */
export async function manualHandoverToCrm(leadId: string) {
  const session = await getServerSession(authOptions);
  const userRole = (session?.user?.role as string) || "";

  if (!["SUPER_ADMIN", "MANAGER"].includes(userRole)) {
    return { error: "Hanya Super Admin / Manager yang dapat mengambil alih Hot Lead ke CRM." };
  }

  const niken = await resolveNikenPic();

  const updated = await prisma.lead.update({
    where: { id: leadId },
    data: {
      currentPicId: niken.id,
      currentPicName: niken.name,
      handoverAt: new Date(),
      status: "CRM_FOLLOW_UP",
    },
  });

  revalidatePath("/admin/follow-up");
  return { success: true, lead: updated };
}

/**
 * Quick Edit Drawer/Modal Save Action for full lead details.
 */
export async function updateLeadFollowUpDetails(
  leadId: string,
  payload: {
    programInterest?: string | null;
    notes?: string | null;
    initialPicName?: string | null;
    currentPicName?: string | null;
    leadTemperature?: LeadTemperatureOption;
    revenueCategory?: string | null;
    nextFollowUpAt?: string | null;
    nextFollowUpNote?: string | null;
    discoverySource?: string | null;
  }
) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) return { error: "Lead tidak ditemukan." };

  const usedCrmSteps = !!(
    lead.handoverAt ||
    lead.fu4At ||
    lead.fu5At ||
    lead.fu6At ||
    lead.fu7At ||
    lead.fu8At
  );

  const nextDate = payload.nextFollowUpAt ? new Date(payload.nextFollowUpAt) : null;
  const newTemp = payload.leadTemperature || (lead.leadTemperature as LeadTemperatureOption) || "Cold";

  let autoRevenue = payload.revenueCategory;
  if (newTemp === "Closing" && !autoRevenue) {
    autoRevenue = usedCrmSteps ? "CRM - Recovery" : "CS - New";
  }

  let nextStatus = lead.status;
  if (newTemp === "Closing") nextStatus = "CLOSED_WON";
  else if (newTemp === "Tidak Berminat" || newTemp === "Stop Kontak") nextStatus = "CLOSED_LOST";
  else nextStatus = lead.handoverAt ? "CRM_FOLLOW_UP" : "CS_FOLLOW_UP";

  const updated = await prisma.lead.update({
    where: { id: leadId },
    data: {
      programInterest: payload.programInterest ?? lead.programInterest,
      notes: payload.notes ?? lead.notes,
      initialPicName: payload.initialPicName ?? lead.initialPicName,
      currentPicName: payload.currentPicName ?? lead.currentPicName,
      leadTemperature: newTemp,
      revenueCategory: autoRevenue ?? lead.revenueCategory,
      nextFollowUpAt: CLOSED_TEMPERATURES.includes(newTemp) ? null : nextDate,
      nextReminderDate: CLOSED_TEMPERATURES.includes(newTemp) ? null : nextDate,
      nextFollowUpNote: payload.nextFollowUpNote ?? lead.nextFollowUpNote,
      discoverySource: payload.discoverySource ?? lead.discoverySource,
      status: nextStatus,
    },
  });

  revalidatePath("/admin/follow-up");
  return { success: true, lead: updated };
}

// Keep legacy submitFollowUp for backward compatibility
export async function submitFollowUp(
  leadId: string,
  stage: number,
  note: string,
  handledBy: string,
  nextReminderDate?: Date,
  isClosedWon: boolean = false
) {
  const status = isClosedWon ? "CLOSED_WON" : stage >= 4 ? "CRM_FOLLOW_UP" : "CS_FOLLOW_UP";

  await prisma.$transaction([
    prisma.followUp.create({
      data: { leadId, stage, note, handledBy },
    }),
    prisma.lead.update({
      where: { id: leadId },
      data: {
        currentStage: stage,
        status: status,
        nextReminderDate: isClosedWon ? null : nextReminderDate,
        nextFollowUpAt: isClosedWon ? null : nextReminderDate,
      },
    }),
  ]);

  revalidatePath("/admin/follow-up");
  return { success: true };
}
