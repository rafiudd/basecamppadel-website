/**
 * Money of one class schedule (a batch of a Kelas): what the participants owe and paid, the court
 * rental and coach fee over all its sessions, and manual lines. Pure — tests/classFinance.test.mjs.
 * Shown on the class page and summed into the Keuangan recap, so both always agree.
 */

import { financeSummary, type AutoLine, type FinanceSummary } from "./eventFinance.ts";
import { sessionHours } from "./classSchedule.ts";
import { formatRupiah } from "./format.ts";
import { courtRentalCost, dayOfWeekFromDateStr, type CourtPricing } from "./venuePricing.ts";

export type ClassLine = { id: string; type: "expense" | "income"; label: string; amount: number };

export type ClassFinance = {
  summary: FinanceSummary;
  /** Class price per participant */
  price: number;
  /** Participants that owe the price (not cancelled or refunded) */
  payers: number;
  /** Computed, not stored: court rental (structured schedules only), coach fee */
  autoExpenses: AutoLine[];
  /** Computed, not stored: registrations */
  autoIncome: AutoLine;
  expenses: ClassLine[];
  income: ClassLine[];
  /** True when the schedule predates picked dates/courts, so court rental can't be computed */
  noCourtData: boolean;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Court rental of a structured schedule: every booked court, on every session date (each date's own day-of-week rates). */
export function scheduleRental(p: { sessionDates: string[]; startTime: string; endTime: string; courts: CourtPricing[] }): number {
  const hours = sessionHours(p.startTime, p.endTime);
  return p.sessionDates.reduce(
    (sum, date) => sum + courtRentalCost({ courts: p.courts, dayOfWeek: dayOfWeekFromDateStr(date), startTime: p.startTime, durationHours: hours }),
    0,
  );
}

export function classScheduleFinance(p: {
  /** Class price per participant, for the whole programme */
  price: number;
  /** `payment_status` of each participant of the schedule */
  statuses: string[];
  /** Sessions of the class and minutes per session (fallback when the schedule has no times) */
  totalSessions: number;
  durationMinutes: number;
  /** Structured schedule fields; absent on older schedules */
  sessionDates?: string[];
  startTime?: string | null;
  endTime?: string | null;
  /** Pricing of the courts booked for every session */
  courts: CourtPricing[];
  coach: { name: string; ratePerHour: number } | null;
  lines: ClassLine[];
}): ClassFinance {
  const owing = p.statuses.filter((s) => s === "pending" || s === "paid");
  const paidCount = owing.filter((s) => s === "paid").length;
  const structured = !!(p.sessionDates?.length && p.startTime && p.endTime);
  const sessions = structured ? p.sessionDates!.length : Math.max(1, p.totalSessions || 1);
  const hoursPerSession = structured ? sessionHours(p.startTime!, p.endTime!) : (p.durationMinutes || 90) / 60;

  const autoExpenses: AutoLine[] = [];
  if (structured) {
    const rental = scheduleRental({ sessionDates: p.sessionDates!, startTime: p.startTime!, endTime: p.endTime!, courts: p.courts });
    autoExpenses.push({
      label: p.courts.length ? `Sewa lapangan · ${p.courts.length} court × ${sessions} sesi × ${round2(hoursPerSession)} jam` : "Sewa lapangan · court belum dipilih",
      amount: rental,
    });
  }
  if (p.coach) {
    const hours = round2(sessions * hoursPerSession);
    autoExpenses.push({ label: `Fee coach · ${p.coach.name} × ${hours} jam`, amount: Math.round(p.coach.ratePerHour * hours) });
  }

  const expenses = p.lines.filter((l) => l.type === "expense");
  const income = p.lines.filter((l) => l.type === "income");
  const sum = (ls: { amount: number }[]) => ls.reduce((s, l) => s + l.amount, 0);

  return {
    summary: financeSummary({
      price: p.price,
      payerCount: owing.length,
      paidAmounts: Array(paidCount).fill(p.price),
      otherIncome: sum(income),
      expense: sum(autoExpenses) + sum(expenses),
    }),
    price: p.price,
    payers: owing.length,
    autoExpenses,
    autoIncome: { label: `Pendaftaran · ${owing.length} peserta × ${formatRupiah(p.price)}`, amount: p.price * owing.length },
    expenses,
    income,
    noCourtData: !structured,
  };
}
