/**
 * Admin "Keuangan": the monthly recap of the money of every Mabar and Kompetisi event and every Kelas
 * schedule. Pure — tests/financeRecap.test.mjs. Each row's numbers come from the same loader as its
 * own Keuangan (event tab / class page), so the recap always matches them.
 */

const MONTHS_LONG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "2026-11" from the `?month=` param, or `fallback` (this month, WIB) when missing or malformed. */
export function parseMonth(param: string | null | undefined, fallback: string): string {
  return param && /^\d{4}-(0[1-9]|1[0-2])$/.test(param) ? param : fallback;
}

/** The Keuangan recap page, on `month` ("2026-11") or this month when omitted. */
export function recapHref(month?: string): string {
  return month ? `/admin/keuangan?month=${month}` : "/admin/keuangan";
}

/** "2026-11" → 2026 */
export function monthYear(month: string): number {
  return Number(month.slice(0, 4));
}

/** 2026 + 10 (0-based, as MONTHS_SHORT is indexed) → "2026-11" */
export function toMonth(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

/** "2026-11" + 1 → "2026-12"; crosses years. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** First and last `event_date` of the month, for a `gte`/`lte` query. */
export function monthBounds(month: string): { start: string; end: string } {
  return { start: `${month}-01`, end: `${month}-${String(daysInMonth(month)).padStart(2, "0")}` };
}

/** "2026-11" → "November 2026" */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS_LONG[m - 1]} ${y}`;
}

/** "2026-11" → "November" */
export function monthName(month: string): string {
  return MONTHS_LONG[Number(month.slice(5, 7)) - 1];
}

/** "2026-11-05" → "5 Nov" */
export function shortDate(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTHS_SHORT[Number(iso.slice(5, 7)) - 1]}`;
}

/** The month's four chart columns: 1–7, 8–14, 15–21, 22–end. */
export function monthWeeks(month: string): { label: string; from: number; to: number }[] {
  const last = daysInMonth(month);
  const mon = MONTHS_SHORT[Number(month.slice(5, 7)) - 1];
  return [
    [1, 7],
    [8, 14],
    [15, 21],
    [22, last],
  ].map(([from, to]) => ({ label: `${from}–${to} ${mon}`, from, to }));
}

/** One event or class schedule of the month, with the totals of its own Keuangan. */
export type RecapEvent = {
  id: string;
  /** Where its Keuangan lives (event tab / class page) */
  href: string;
  title: string;
  /** Under the title: a class's session dates; null for events */
  detail?: string | null;
  /** YYYY-MM-DD (a class: its first session) */
  date: string;
  venue: string | null;
  type: "mabar" | "kompetisi" | "kelas";
  /** Players (mabar, kelas) or teams (kompetisi) that owe the price */
  payers: number;
  income: number;
  expense: number;
  net: number;
  unpaidCount: number;
  unpaidAmount: number;
};

export const RECAP_TYPE_LABEL: Record<RecapEvent["type"], string> = { mabar: "Mabar", kompetisi: "Kompetisi", kelas: "Kelas" };

/** What `payers` counts for a type. */
export const RECAP_UNIT: Record<RecapEvent["type"], string> = { mabar: "peserta", kompetisi: "tim", kelas: "peserta" };

/** Columns the "Semua event" table can sort by. */
export type RecapSortKey = "date" | "title" | "income" | "expense" | "net" | "unpaid";

/** The table rows sorted by a column (1 = ascending, -1 = descending); ties fall back to date, then title. */
export function sortRecapRows(rows: RecapEvent[], key: RecapSortKey, dir: 1 | -1): RecapEvent[] {
  const value: Record<RecapSortKey, (e: RecapEvent) => number | string> = {
    date: (e) => e.date,
    title: (e) => e.title.toLowerCase(),
    income: (e) => e.income,
    expense: (e) => e.expense,
    net: (e) => e.net,
    unpaid: (e) => e.unpaidAmount,
  };
  return [...rows].sort((a, b) => {
    const va = value[key](a);
    const vb = value[key](b);
    if (va !== vb) return (va < vb ? -1 : 1) * dir;
    return a.date.localeCompare(b.date) || a.title.localeCompare(b.title);
  });
}

export type MonthRecap = {
  income: number;
  expense: number;
  net: number;
  marginPct: number | null;
  /** Income change vs the previous month in whole percent; null when last month had none */
  incomeChangePct: number | null;
  unpaidAmount: number;
  unpaidPlayers: number;
  unpaidEvents: number;
  weeks: { label: string; income: number; expense: number; events: number }[];
  /** Highest income first; only types that had an event */
  byType: { type: RecapEvent["type"]; label: string; events: number; income: number; net: number }[];
};

export function buildMonthRecap(month: string, events: RecapEvent[], previousIncome: number): MonthRecap {
  const sum = (f: (e: RecapEvent) => number, list = events) => list.reduce((s, e) => s + f(e), 0);
  const income = sum((e) => e.income);
  const expense = sum((e) => e.expense);
  const net = income - expense;
  const unpaid = events.filter((e) => e.unpaidCount > 0);

  const weeks = monthWeeks(month).map((w) => {
    const inWeek = events.filter((e) => {
      const day = Number(e.date.slice(8, 10));
      return day >= w.from && day <= w.to;
    });
    return { label: w.label, income: sum((e) => e.income, inWeek), expense: sum((e) => e.expense, inWeek), events: inWeek.length };
  });

  const byType = (Object.keys(RECAP_TYPE_LABEL) as RecapEvent["type"][])
    .map((type) => {
      const list = events.filter((e) => e.type === type);
      return { type, label: RECAP_TYPE_LABEL[type], events: list.length, income: sum((e) => e.income, list), net: sum((e) => e.net, list) };
    })
    .filter((t) => t.events > 0)
    .sort((a, b) => b.income - a.income);

  return {
    income,
    expense,
    net,
    marginPct: income > 0 ? Math.round((net / income) * 100) : null,
    incomeChangePct: previousIncome > 0 ? Math.round(((income - previousIncome) / previousIncome) * 100) : null,
    unpaidAmount: sum((e) => e.unpaidAmount),
    unpaidPlayers: sum((e) => e.unpaidCount),
    unpaidEvents: unpaid.length,
    weeks,
    byType,
  };
}

/** "Rp1,83 jt" / "Rp450 rb" / "Rp0": short money for chart labels. */
export function shortRupiah(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}Rp${(abs / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 2 })} jt`;
  if (abs >= 1_000) return `${sign}Rp${Math.round(abs / 1_000).toLocaleString("id-ID")} rb`;
  return `${sign}Rp${abs}`;
}
