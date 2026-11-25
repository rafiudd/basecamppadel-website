/**
 * Structured class schedules: the session dates, start/end time and courts an admin picks, and the
 * text labels every older reader still shows ("Sab, 7, 14, 21 & 28 Nov", "09.00–10.30"). Pure —
 * tests/classSchedule.test.mjs.
 */

const DAY_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

const parts = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
};

const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const isHHMM = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** "2026-11-07" + 7 → "2026-11-14" */
export function addDays(iso: string, days: number): string {
  const { y, m, d } = parts(iso);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The session dates as the label the schedule list, public page and WA reminders show. Same weekday:
 * "Sab, 7, 14, 21 & 28 Nov" (the month after the last day of each month); mixed weekdays name each
 * day: "Sab 31 Okt, Rab 4 Nov & Sab 7 Nov".
 */
export function sessionDatesLabel(dates: string[]): string {
  if (!dates.length) return "";
  const ds = [...dates].sort().map(parts);
  const and = (items: string[]) => (items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")} & ${items.at(-1)}`);
  if (ds.every((d) => d.weekday === ds[0].weekday)) {
    const items = ds.map((d, i) => {
      const next = ds[i + 1];
      return next && next.m === d.m && next.y === d.y ? String(d.d) : `${d.d} ${MONTH_SHORT[d.m - 1]}`;
    });
    return `${DAY_SHORT[ds[0].weekday]}, ${and(items)}`;
  }
  return and(ds.map((d) => `${DAY_SHORT[d.weekday]} ${d.d} ${MONTH_SHORT[d.m - 1]}`));
}

/** "09:00", "10:30" → "09.00–10.30" */
export function timeRangeLabel(start: string, end: string): string {
  return `${start.replace(":", ".")}–${end.replace(":", ".")}`;
}

/** "09:00" + 90 minutes → "10:30" (same day, capped at 23:59). */
export function addMinutesHHMM(start: string, add: number): string {
  const total = Math.min(23 * 60 + 59, minutes(start) + add);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Hours of one session from its times (1.5 for 09:00–10:30). */
export function sessionHours(start: string, end: string): number {
  return Math.max(0, minutes(end) - minutes(start)) / 60;
}

export type ScheduleInput = { dates: string[]; startTime: string; endTime: string };

/**
 * A posted schedule checked against the class (`sessions` dates needed), or the message for the admin.
 * On success the dates come back sorted, plus the labels and `start_date` to store.
 */
export function checkSchedule(
  input: ScheduleInput,
  sessions: number,
): { error: string } | { dates: string[]; startDate: string; datesLabel: string; timeRange: string } {
  const dates = input.dates.filter(Boolean);
  if (dates.length !== sessions) return { error: `Isi ${sessions} tanggal sesi.` };
  if (!dates.every(isIsoDate)) return { error: "Ada tanggal sesi yang tidak valid." };
  if (new Set(dates).size !== dates.length) return { error: "Ada tanggal sesi yang sama." };
  if (!isHHMM(input.startTime) || !isHHMM(input.endTime)) return { error: "Isi jam mulai dan jam selesai." };
  if (minutes(input.endTime) <= minutes(input.startTime)) return { error: "Jam selesai harus setelah jam mulai." };
  const sorted = [...dates].sort();
  return { dates: sorted, startDate: sorted[0], datesLabel: sessionDatesLabel(sorted), timeRange: timeRangeLabel(input.startTime, input.endTime) };
}
