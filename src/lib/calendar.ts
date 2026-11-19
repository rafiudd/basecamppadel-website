/** Month-calendar date math on plain "YYYY-MM-DD" / "YYYY-MM" strings (UTC arithmetic, so no timezone drift). */

export type YearMonth = { y: number; m: number };

export const MONTHS_LONG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

/** Today on the WIB calendar, "YYYY-MM-DD". */
export function todayWib(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

/** "2026-11" -> { y: 2026, m: 11 }; null when missing or malformed. */
export function parseMonth(value: string | undefined): YearMonth | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const m = Number(match[2]);
  return m >= 1 && m <= 12 ? { y: Number(match[1]), m } : null;
}

/** The month a "YYYY-MM-DD" date falls in. */
export const monthOf = (isoDate: string): YearMonth => ({ y: Number(isoDate.slice(0, 4)), m: Number(isoDate.slice(5, 7)) });

/** { y: 2026, m: 11 } -> "2026-11" */
export const monthKey = ({ y, m }: YearMonth) => `${y}-${String(m).padStart(2, "0")}`;

/** { y: 2026, m: 11 } -> "November 2026" */
export const monthTitle = ({ y, m }: YearMonth) => `${MONTHS_LONG[m - 1]} ${y}`;

/** The month `delta` months away (negative = earlier). */
export function shiftMonth({ y, m }: YearMonth, delta: number): YearMonth {
  const index = y * 12 + (m - 1) + delta;
  return { y: Math.floor(index / 12), m: (index % 12) + 1 };
}

/** Every day of the Monday-first weeks covering the month, as "YYYY-MM-DD". */
export function monthGrid({ y, m }: YearMonth): string[] {
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const day = new Date(first);
  day.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const end = new Date(last);
  end.setUTCDate(last.getUTCDate() + ((7 - last.getUTCDay()) % 7));
  const days: string[] = [];
  for (; day <= end; day.setUTCDate(day.getUTCDate() + 1)) days.push(day.toISOString().slice(0, 10));
  return days;
}

/** Whole days from `from` to `to` ("YYYY-MM-DD"); 2 for an event two days ahead (H-2), negative when past. */
export function daysUntil(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
