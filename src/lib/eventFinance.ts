/**
 * Keuangan tab of an event: who has to pay, who has paid, and the totals. Pure — safe on server and
 * client (tests/eventFinance.test.mjs).
 */

import { normalizeWhatsapp } from "./accountRules.ts";
import type { EventPayment, EventTransaction } from "./database.types.ts";

export const PAYMENT_METHODS = ["transfer", "qris", "cash"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  transfer: "Transfer bank",
  qris: "QRIS",
  cash: "Cash di lokasi",
};

export function isPaymentMethod(v: string): v is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(v);
}

/**
 * One registration that owes the event's price: a mabar player (from Reclub or added on the web) or
 * a kompetisi team. A payer is matched to its payment by any id it has, so a Reclub participant
 * linked to a web player later keeps the payment made before the link.
 */
export type Payer = {
  key: string;
  name: string;
  playerId: string | null;
  reclubUserId: number | null;
  teamId: string | null;
  /** 628…, for the "Ingatkan via WA" link; null when nobody on the row has a number */
  whatsapp: string | null;
};

export type PaymentLike = {
  id: string;
  player_id: string | null;
  reclub_user_id: number | null;
  team_id: string | null;
  amount: number;
  method: PaymentMethod;
  paid_at: string;
};

type PlayerLite = { id: string; name: string; whatsapp: string | null; reclub_user_id?: number | null };

/**
 * Mabar payers, the same people the Peserta tab lists as registered: confirmed Reclub participants
 * (linked to a web player when one carries their Reclub id), then web registrations not already
 * there through that link.
 */
export function mabarPayers(p: {
  reclub: { reclub_user_id: number; name: string; status: string }[];
  webPlayerIds: string[];
  players: PlayerLite[];
}): Payer[] {
  const byId = new Map(p.players.map((pl) => [pl.id, pl]));
  const byReclubId = new Map(p.players.filter((pl) => pl.reclub_user_id != null).map((pl) => [pl.reclub_user_id as number, pl]));
  const payers: Payer[] = [];
  const seen = new Set<string>();
  for (const rp of p.reclub) {
    if (rp.status !== "confirmed") continue;
    const linked = byReclubId.get(rp.reclub_user_id);
    if (linked) seen.add(linked.id);
    payers.push({
      key: `reclub:${rp.reclub_user_id}`,
      name: rp.name,
      playerId: linked?.id ?? null,
      reclubUserId: rp.reclub_user_id,
      teamId: null,
      whatsapp: linked?.whatsapp || null,
    });
  }
  for (const id of p.webPlayerIds) {
    const pl = byId.get(id);
    if (!pl || seen.has(id)) continue;
    seen.add(id);
    payers.push({ key: `player:${id}`, name: pl.name, playerId: id, reclubUserId: pl.reclub_user_id ?? null, teamId: null, whatsapp: pl.whatsapp || null });
  }
  return payers;
}

/** Kompetisi payers: one per team (the price is per team); the reminder goes to the first player with a number. */
export function kompetisiPayers(p: {
  teams: { id: string; name: string }[];
  links: { team_id: string; player_id: string; slot: number }[];
  players: PlayerLite[];
}): Payer[] {
  const byId = new Map(p.players.map((pl) => [pl.id, pl]));
  return p.teams.map((t) => {
    const members = p.links
      .filter((l) => l.team_id === t.id)
      .sort((a, b) => a.slot - b.slot)
      .map((l) => byId.get(l.player_id));
    return {
      key: `team:${t.id}`,
      name: t.name,
      playerId: null,
      reclubUserId: null,
      teamId: t.id,
      whatsapp: members.find((m) => m?.whatsapp)?.whatsapp || null,
    };
  });
}

/** The payment recorded for this payer, matched by team, web player, or Reclub id. */
export function paymentFor<T extends PaymentLike>(payer: Payer, payments: T[]): T | null {
  return (
    payments.find(
      (pm) =>
        (payer.teamId && pm.team_id === payer.teamId) ||
        (payer.playerId && pm.player_id === payer.playerId) ||
        (payer.reclubUserId != null && pm.reclub_user_id === payer.reclubUserId),
    ) ?? null
  );
}

export type FinanceSummary = {
  /** Registrations (price × payers) + other income */
  income: number;
  /** Money in: what paid payers paid + other income */
  received: number;
  paidCount: number;
  unpaidCount: number;
  /** What the unpaid payers still owe at the current price */
  unpaidAmount: number;
  expense: number;
  net: number;
  /** Net / received in whole percent; null without received income */
  marginPct: number | null;
};

export function financeSummary(p: {
  price: number;
  payerCount: number;
  /** Amounts of the payments that match a current payer */
  paidAmounts: number[];
  otherIncome: number;
  expense: number;
}): FinanceSummary {
  const income = p.price * p.payerCount + p.otherIncome;
  const received = p.paidAmounts.reduce((s, a) => s + a, 0) + p.otherIncome;
  const paidCount = p.paidAmounts.length;
  // a free event: nobody owes anything
  const unpaidCount = p.price > 0 ? Math.max(0, p.payerCount - paidCount) : 0;
  const net = received - p.expense;
  return {
    income,
    received,
    paidCount,
    unpaidCount,
    unpaidAmount: unpaidCount * p.price,
    expense: p.expense,
    net,
    marginPct: received > 0 ? Math.round((net / received) * 100) : null,
  };
}

/** What the Keuangan tab shows (loaded by loadEventFinance on the event page). */
export type PayerRow = Payer & { payment: EventPayment | null };
export type AutoLine = { label: string; amount: number };

export type EventFinance = {
  summary: FinanceSummary;
  payers: PayerRow[];
  /** Computed, not stored: court rental, coach fee */
  autoExpenses: AutoLine[];
  /** Computed, not stored: registrations */
  autoIncome: AutoLine;
  expenses: EventTransaction[];
  income: EventTransaction[];
};

/** wa.me link reminding a payer to pay; null without a valid number. */
export function paymentReminderWaLink(p: {
  phone: string | null | undefined;
  name: string;
  title: string;
  /** "Rabu, 18 Nov" or null */
  day: string | null;
  /** "07:00" or null */
  time: string | null;
  /** "Rp90.000" */
  amount: string;
}): string | null {
  const clean = p.phone ? normalizeWhatsapp(p.phone) : null;
  if (!clean) return null;
  const when = [p.day, p.time && `${p.time.replace(":", ".")} WIB`].filter(Boolean).join(" · ");
  const msg = [
    `Halo ${p.name}, ini pengingat pembayaran dari Basecamp Padel:`,
    "",
    `*${p.title}*`,
    when || null,
    `Biaya: ${p.amount}`,
    "",
    "Mohon dibayar sebelum main ya. Terima kasih!",
  ]
    .filter((l) => l !== null)
    .join("\n");
  return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`;
}
