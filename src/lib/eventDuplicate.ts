/**
 * "Duplikat event": what a copy of an event keeps and what starts over. Pure — safe on server and
 * client (tests/eventDuplicate.test.mjs).
 */

import { EMPTY_PREP, newItemId, type EventPrep } from "./eventPrep.ts";

/** The optional parts of the source event the admin can tick in the Duplikat dialog. */
export type DuplicateCopy = {
  /** Same coach, but confirmation starts over */
  coach: boolean;
  /** Equipment list + PIC, every item back to "not done" */
  items: boolean;
  /** Manual expense lines from the Keuangan tab (court rental and coach fee are computed anyway) */
  expenses: boolean;
  /** Players (mabar) or teams (kompetisi); usually off, people sign up again */
  participants: boolean;
};

/** Names and counts from the source event, for the "Ikut disalin" list (loaded on the event page). */
export type DuplicateInfo = {
  /** "Mexicano" / "Kompetisi · 8 tim" */
  formatLabel: string;
  presetName: string | null;
  /** Null when the event has no coach */
  coachName: string | null;
  itemCount: number;
  /** Manual expense lines on the Keuangan tab */
  expenseLabels: string[];
  /** Active players (mabar) or teams (kompetisi) */
  participantCount: number;
};

/** "2026-11-18" + 7 → "2026-11-25" (calendar days, no time zone involved). */
export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The new event's default date: one week after the source (same weekday), or empty when it had none. */
export function defaultDuplicateDate(sourceDate: string | null): string {
  return sourceDate ? addDaysIso(sourceDate, 7) : "";
}

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.slice(0, 5).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/**
 * Start and end time ("07:00", "09:00") → duration in hours. Null when the end isn't after the start
 * (an event never runs past midnight here).
 */
export function durationFromTimes(start: string, end: string): number | null {
  const diff = minutesOf(end) - minutesOf(start);
  return diff > 0 ? diff / 60 : null;
}

/**
 * Start + end time → the event's duration, or the message telling the admin what's wrong. The
 * duration must be whole half hours, like the wizard's and the Edit form's duration field (step 0.5),
 * or the Edit form would refuse to save it later.
 */
export function durationOrError(start: string, end: string): { hours: number } | { error: string } {
  const hours = durationFromTimes(start, end);
  if (!hours) return { error: "Jam selesai harus setelah jam mulai." };
  if (!Number.isInteger(hours * 2)) return { error: "Durasi harus kelipatan 30 menit. Sesuaikan jam selesai." };
  return { hours };
}

/**
 * The copy's `prep`: the venue always starts over as "Belum booked"; the coach (when ticked) is kept
 * with a fresh rate and no sent/confirmed marks; the checklist (when ticked) keeps labels and PIC but
 * every item is open again. `coachRate` = the coach's current Rp/hour, read on the server.
 */
export function duplicatePrep(source: EventPrep, copy: Pick<DuplicateCopy, "coach" | "items">, coachRate: number): EventPrep {
  const keepCoach = copy.coach && !!source.coach_id;
  return {
    ...EMPTY_PREP,
    coach_needed: copy.coach ? source.coach_needed : EMPTY_PREP.coach_needed,
    coach_id: keepCoach ? source.coach_id : null,
    coach_rate: keepCoach ? coachRate : 0,
    coach_hours: keepCoach ? source.coach_hours : 0,
    items: copy.items ? source.items.map((it) => ({ id: newItemId(), label: it.label, done: false, pic: it.pic })) : [],
  };
}
