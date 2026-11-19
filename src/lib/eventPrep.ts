/**
 * Event preparation ("Persiapan"): venue booking, coach, and the equipment checklist. Stored as one
 * `prep` object on the event document, so duplicating an event can copy it whole. Pure — safe on
 * both server and client.
 */

import { courtRentalCost, dayOfWeekFromDateStr, type HourRate } from "./venuePricing.ts";
import { courtLabel } from "./format.ts";
import { normalizeWhatsapp } from "./accountRules.ts";

export type PrepItem = { id: string; label: string; done: boolean; pic: string };

export type EventPrep = {
  venue_booked: boolean;
  /** Booking number from the venue */
  venue_booking_no: string;
  /** Name the court is booked under */
  venue_booking_name: string;
  /** Admin asked for a reminder to settle the venue payment the day before (sent by the H-1 job, still to come) */
  venue_remind_payment: boolean;
  /** Down payment already paid to the venue, Rp */
  venue_dp_amount: number;
  /** false = this event runs without a coach (counts as ready) */
  coach_needed: boolean;
  coach_id: string | null;
  /** The coach's Rp/hour, copied from the coach when chosen (server-side) so later rate changes don't touch this event */
  coach_rate: number;
  /** Hours the coach is paid for; 0 = the event's duration */
  coach_hours: number;
  /** When the confirmation WhatsApp was last sent (ISO) */
  coach_sent_at: string | null;
  /** When the admin marked the coach as confirmed (ISO) */
  coach_confirmed_at: string | null;
  items: PrepItem[];
};

export const EMPTY_PREP: EventPrep = {
  venue_booked: false,
  venue_booking_no: "",
  venue_booking_name: "",
  venue_remind_payment: false,
  venue_dp_amount: 0,
  coach_needed: true,
  coach_id: null,
  coach_rate: 0,
  coach_hours: 0,
  coach_sent_at: null,
  coach_confirmed_at: null,
  items: [],
};

export const MAX_PREP_ITEMS = 30;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isoOrNull = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
const money = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
/** Whole hours, 0–24 */
const hours = (v: unknown) => Math.min(24, Math.max(0, Math.round(Number(v) || 0)));

/** Any stored or posted value → a complete, sane EventPrep (old events have none). */
export function normalizePrep(raw: unknown): EventPrep {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const items = Array.isArray(r.items) ? r.items : [];
  return {
    venue_booked: r.venue_booked === true,
    venue_booking_no: text(r.venue_booking_no, 60),
    venue_booking_name: text(r.venue_booking_name, 80),
    venue_remind_payment: r.venue_remind_payment === true,
    venue_dp_amount: money(r.venue_dp_amount),
    coach_needed: r.coach_needed !== false,
    coach_id: text(r.coach_id, 64) || null,
    coach_rate: money(r.coach_rate),
    coach_hours: hours(r.coach_hours),
    coach_sent_at: isoOrNull(r.coach_sent_at),
    coach_confirmed_at: isoOrNull(r.coach_confirmed_at),
    items: items
      .map((it) => {
        const o = it && typeof it === "object" ? (it as Record<string, unknown>) : {};
        return { id: text(o.id, 40) || newItemId(), label: text(o.label, 80), done: o.done === true, pic: text(o.pic, 60) };
      })
      .filter((it) => it.label)
      .slice(0, MAX_PREP_ITEMS),
  };
}

export function newItemId() {
  return Math.random().toString(36).slice(2, 10);
}

export type PrepPart = "venue" | "coach" | "items";

export type PrepStatus = {
  ready: Record<PrepPart, boolean>;
  readyCount: number;
  total: number;
  /** One short line per part that isn't ready, e.g. "Venue belum booked" */
  issues: string[];
};

/**
 * Ready rules: venue booked; coach not needed, or chosen and confirmed; at least one item and every
 * item done. An empty checklist counts as "not filled in yet", not as "nothing needed".
 */
export function prepStatus(prep: EventPrep): PrepStatus {
  const openItems = prep.items.filter((i) => !i.done);
  const ready = {
    venue: prep.venue_booked,
    coach: !prep.coach_needed || (!!prep.coach_id && !!prep.coach_confirmed_at),
    items: prep.items.length > 0 && openItems.length === 0,
  };
  const issues: string[] = [];
  if (!ready.venue) issues.push("Venue belum booked");
  if (!ready.coach) issues.push(prep.coach_id ? "Coach belum konfirmasi" : "Coach belum dipilih");
  if (!ready.items) issues.push(prep.items.length ? `Alat belum siap: ${openItems.map((i) => i.label).join(", ")}` : "Alat belum diisi");
  const readyCount = Object.values(ready).filter(Boolean).length;
  return { ready, readyCount, total: 3, issues };
}

/**
 * A posted prep (wizard or Persiapan form) merged onto the stored one. The browser only says whether
 * the coach is confirmed and how many hours; the server owns the rest: confirmation keeps its first
 * time, switching to another coach clears the sent and confirmed marks, and the rate is the stored
 * one for the same coach, else the chosen coach's current rate (`coachRate`, read from the coach).
 */
export function mergePostedPrep(posted: EventPrep, before: EventPrep | null, now: string, coachRate: number): EventPrep {
  const sameCoach = !!before && before.coach_id === posted.coach_id;
  return {
    ...posted,
    coach_rate: !posted.coach_id ? 0 : sameCoach && before.coach_rate > 0 ? before.coach_rate : coachRate,
    coach_sent_at: sameCoach ? before.coach_sent_at : null,
    coach_confirmed_at: posted.coach_confirmed_at && posted.coach_id ? (sameCoach && before.coach_confirmed_at) || now : null,
  };
}

/** Coach fee of an event: rate × whole hours, the hours defaulting to the event's duration (rounded). */
export function coachFee(prep: Pick<EventPrep, "coach_rate" | "coach_hours">, eventHours: number): { hours: number; total: number } {
  const h = prep.coach_hours > 0 ? prep.coach_hours : Math.max(1, Math.round(eventHours));
  return { hours: h, total: Math.round(prep.coach_rate * h) };
}

/** WhatsApp text asking a coach to confirm an event. */
export function coachConfirmMessage(p: {
  coachName: string;
  title: string;
  /** "Rabu, 18 Nov" or null */
  day: string | null;
  /** "07:00" or null */
  time: string | null;
  durationHours: number;
  venue: string | null;
}) {
  const when = [p.day, p.time && `${p.time.replace(":", ".")} WIB`, `${p.durationHours} jam`].filter(Boolean).join(" · ");
  const lines = [
    `Halo Coach ${p.coachName}, ini konfirmasi jadwal dari Basecamp Padel:`,
    "",
    `*${p.title}*`,
    when,
    p.venue,
    "",
    "Mohon balas *YA* kalau bisa hadir. Terima kasih!",
  ];
  return lines.filter((l) => l !== null).join("\n");
}

/** Builds the direct wa.me link with prefilled coach confirmation message. */
export function coachConfirmWaLink(p: {
  phone: string | null | undefined;
  coachName: string;
  title: string;
  day?: string | null;
  time?: string | null;
  durationHours: number;
  venue?: string | null;
}): string | null {
  if (!p.phone) return null;
  const clean = normalizeWhatsapp(p.phone);
  if (!clean) return null;

  const msg = coachConfirmMessage({
    coachName: p.coachName,
    title: p.title,
    day: p.day ?? null,
    time: p.time ?? null,
    durationHours: p.durationHours,
    venue: p.venue ?? null,
  });
  return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`;
}

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}.${String(minutes % 60).padStart(2, "0")}`;

/**
 * "Padel Hubz · Court 1, Court 2 · 07.00–09.00": what is being booked, shown on the Venue card.
 * Null until a venue is chosen; courts and time are left out while they are missing.
 */
export function venueSummary(p: { venue: string | null; courts: string[]; startTime: string | null; durationHours: number }): string | null {
  if (!p.venue) return null;
  let time: string | null = null;
  if (p.startTime) {
    const [h, m] = p.startTime.slice(0, 5).split(":").map(Number);
    const start = (h || 0) * 60 + (m || 0);
    const end = Math.min(start + Math.round((p.durationHours || 0) * 60), 24 * 60);
    time = end > start ? `${hhmm(start)}–${hhmm(end)}` : hhmm(start);
  }
  return [p.venue, p.courts.join(", ") || null, time].filter(Boolean).join(" · ");
}

/**
 * Court-rental cost of an event from the venue's court prices (src/lib/venuePricing.ts): each booked
 * court's rate, hour by hour, over the event's time. Null while date, start time or courts are
 * missing; 0 when those courts have no price set yet.
 */
export function rentalEstimate(
  event: { event_date: string | null; start_time: string | null; duration_hours: number },
  courts: { id: string; price_per_hour?: number | null }[],
  hourRates: (HourRate & { court_id: string })[],
): number | null {
  if (!event.event_date || !event.start_time || !courts.length) return null;
  return courtRentalCost({
    courts: courts.map((c) => ({ basePricePerHour: c.price_per_hour || 0, rates: hourRates.filter((r) => r.court_id === c.id) })),
    dayOfWeek: dayOfWeekFromDateStr(event.event_date),
    startTime: event.start_time.slice(0, 5),
    durationHours: event.duration_hours || 2,
  });
}

/** A coach as the Persiapan editor lists it. */
export type CoachOption = {
  id: string;
  name: string;
  hasWhatsapp: boolean;
  whatsapp?: string | null;
  /** Rp/hour, 0 = not set */
  ratePerHour: number;
};

export function toCoachOption(c: { id: string; name: string; whatsapp?: string | null; rate_per_hour?: number | null }): CoachOption {
  const wa = c.whatsapp?.trim() || null;
  return {
    id: c.id,
    name: c.name,
    hasWhatsapp: !!wa,
    whatsapp: wa,
    ratePerHour: Number(c.rate_per_hour) || 0,
  };
}

/** What the Persiapan editor shows about the event itself (from its details, not from `prep`). */
export type PrepContext = {
  /** "Padel Hubz · Court 1 · 07.00–09.00"; null while no venue is chosen */
  venueSummary: string | null;
  /** Event duration, the coach's hours when none are typed */
  eventHours: number;
  /** Court rental from the court prices; null while date, time or courts are missing */
  rentalCost: number | null;
  /** Admin page of the venue, linked when its courts have no price */
  venueHref: string | null;
};

/** One builder for the event page and the create wizard, so both show the same numbers. */
export function prepContext(p: {
  venueId: string | null;
  venueName: string | null;
  /** The event's booked courts only */
  courts: { id: string; name: string; price_per_hour?: number | null }[];
  hourRates: (HourRate & { court_id: string })[];
  eventDate: string | null;
  startTime: string | null;
  durationHours: number;
}): PrepContext {
  const eventHours = p.durationHours || 2;
  return {
    venueSummary: venueSummary({ venue: p.venueName, courts: p.courts.map((c) => courtLabel(c.name)), startTime: p.startTime, durationHours: eventHours }),
    eventHours,
    rentalCost: rentalEstimate({ event_date: p.eventDate, start_time: p.startTime, duration_hours: eventHours }, p.courts, p.hourRates),
    venueHref: p.venueId ? `/admin/venues/${p.venueId}` : null,
  };
}
