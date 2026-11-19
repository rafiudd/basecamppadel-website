/**
 * Pure CRM funnel, time-slot preference, and recommendation helpers
 * (no server/DB imports, unit-tested with `npm test`).
 */

import { LEVEL_PIN, type PlayerLevelName } from "./coaching.ts";

export type CrmStage = "new_reclub" | "mabar_coach" | "ready_battle" | "has_pin";
export type CrmTimeSlot = "pagi" | "sore" | "malam";

export const CRM_STAGES: {
  key: CrmStage;
  step: number;
  title: string;
  subtitle: string;
}[] = [
  { key: "new_reclub", step: 1, title: "1 · Baru dari Reclub", subtitle: "Belum ikut Mabar with Coach" },
  { key: "mabar_coach", step: 2, title: "2 · Mabar with Coach", subtitle: "Target 3× sebelum Battle" },
  { key: "ready_battle", step: 3, title: "3 · Siap Mexicano Battle", subtitle: "Sudah 3× mabar" },
  { key: "has_pin", step: 4, title: "4 · Dapat pin", subtitle: "Hasil Mexicano Battle" },
];

export const CRM_TIME_LABELS: Record<CrmTimeSlot, string> = {
  pagi: "Biasa main pagi",
  sore: "Biasa main sore",
  malam: "Biasa main malam",
};

export type CrmHistoryItem = {
  date: string; // YYYY-MM-DD
  title: string;
  sub: string;
  kind: "event" | "reclub" | "wa" | "email" | "invited" | "note";
};

export type CrmCard = {
  key: string; // "p:<playerId>" | "r:<reclubUserId>" | "l:<leadId>"
  playerId: string | null;
  reclubUserId: number | null;
  leadId: string | null;
  name: string;
  gender: "M" | "F" | null;
  photoUrl: string | null;
  reclubUsername: string | null;
  whatsapp: string | null;
  email: string | null;
  stage: CrmStage;
  mabarCount: number;
  coachingCount: number;
  pinName: string | null; // e.g. "Pin Kuning"
  level: string | null;
  preferredTime: CrmTimeSlot | null;
  venues: string[];
  lastActivityDate: string | null;
  nextStep: string;
  history: CrmHistoryItem[];
};

/** Classifies HH:MM into Pagi (<11.00), Sore (11.00–17.59), or Malam (>=18.00). */
export function classifyTimeSlot(time: string | null | undefined): CrmTimeSlot | null {
  if (!time) return null;
  const m = time.match(/^(\d{1,2}):/);
  if (!m) return null;
  const hour = Number(m[1]);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  if (hour < 11) return "pagi";
  if (hour < 18) return "sore";
  return "malam";
}

/** Returns "Pin <Color>" if level is a recognized pin level, else null. */
export function pinLabelForLevel(level: string | null | undefined): string | null {
  if (!level) return null;
  const color = LEVEL_PIN[level as PlayerLevelName];
  return color ? `Pin ${color}` : null;
}

/** Determines automatic CRM funnel stage from pin status and Mabar participation count. */
export function determineCrmStage(input: {
  pinName: string | null;
  mabarCount: number;
}): CrmStage {
  if (input.pinName) return "has_pin";
  if (input.mabarCount >= 3) return "ready_battle";
  if (input.mabarCount >= 1) return "mabar_coach";
  return "new_reclub";
}

/** Picks the most frequent time slot from a list of HH:MM strings. */
export function dominantTimeSlot(times: (string | null | undefined)[]): CrmTimeSlot | null {
  const counts = new Map<CrmTimeSlot, number>();
  for (const t of times) {
    const slot = classifyTimeSlot(t);
    if (!slot) continue;
    counts.set(slot, (counts.get(slot) ?? 0) + 1);
  }
  let best: CrmTimeSlot | null = null;
  let bestCount = 0;
  for (const [slot, count] of counts) {
    if (count > bestCount) {
      best = slot;
      bestCount = count;
    }
  }
  return best;
}

/** Builds the "Langkah berikutnya" text for a CRM card. */
export function nextStepRecommendation(input: {
  stage: CrmStage;
  mabarCount: number;
  pinName: string | null;
  upcomingHint?: string | null;
}): string {
  const slotSuffix = input.upcomingHint ? ` ${input.upcomingHint}` : "";
  switch (input.stage) {
    case "new_reclub":
      return `Ajak Mabar with Coach pertama.${slotSuffix}`;
    case "mabar_coach": {
      const remaining = Math.max(1, 3 - input.mabarCount);
      return `${remaining}× Mabar with Coach lagi, lalu siap ikut Mexicano Battle.${slotSuffix}`;
    }
    case "ready_battle":
      return `Sudah ${input.mabarCount}× mabar! Daftarkan ke Mexicano Battle berikutnya.${slotSuffix}`;
    case "has_pin":
      return `Hasil ${input.pinName ?? "Pin"}. Tawarkan kelas sesuai teknik pin.`;
  }
}
