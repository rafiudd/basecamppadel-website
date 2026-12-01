// Run: npm test  (node --test with TypeScript type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { financeSummary, isPaymentMethod, kompetisiPayers, mabarPayers, paymentFor, paymentReminderWaLink } from "../src/lib/eventFinance.ts";

const PLAYERS = [
  { id: "p-antik", name: "Antik", whatsapp: "6281111111111", reclub_user_id: 11 },
  { id: "p-hanna", name: "Hanna", whatsapp: null, reclub_user_id: null },
  { id: "p-sj", name: "SJ", whatsapp: "6282222222222", reclub_user_id: null },
];

test("mabarPayers: confirmed Reclub participants, then web players not already linked", () => {
  const payers = mabarPayers({
    reclub: [
      { reclub_user_id: 11, name: "Antik R", status: "confirmed" },
      { reclub_user_id: 12, name: "Emilia", status: "confirmed" },
      { reclub_user_id: 13, name: "Waitlist", status: "waitlisted" },
    ],
    webPlayerIds: ["p-antik", "p-hanna"],
    players: PLAYERS,
  });
  assert.deepEqual(payers.map((p) => p.key), ["reclub:11", "reclub:12", "player:p-hanna"]);
  assert.equal(payers[0].playerId, "p-antik");
  assert.equal(payers[0].whatsapp, "6281111111111");
  assert.equal(payers[1].playerId, null);
});

test("kompetisiPayers: one per team, WA from the first player that has one", () => {
  const payers = kompetisiPayers({
    teams: [{ id: "t1", name: "Hanna / SJ" }],
    links: [
      { team_id: "t1", player_id: "p-sj", slot: 2 },
      { team_id: "t1", player_id: "p-hanna", slot: 1 },
    ],
    players: PLAYERS,
  });
  assert.equal(payers.length, 1);
  assert.equal(payers[0].teamId, "t1");
  assert.equal(payers[0].whatsapp, "6282222222222");
});

test("paymentFor: matches by team, player or Reclub id", () => {
  const pay = (over) => ({ id: "x", player_id: null, reclub_user_id: null, team_id: null, amount: 90000, method: "qris", paid_at: "2026-11-16T03:00:00Z", ...over });
  const linked = { key: "reclub:11", name: "Antik", playerId: "p-antik", reclubUserId: 11, teamId: null, whatsapp: null };
  assert.equal(paymentFor(linked, [pay({ id: "a", reclub_user_id: 11 })])?.id, "a");
  // paid while still an unlinked web registration, linked to Reclub later
  assert.equal(paymentFor(linked, [pay({ id: "b", player_id: "p-antik" })])?.id, "b");
  assert.equal(paymentFor(linked, [pay({ player_id: "p-other", reclub_user_id: 99 })]), null);
  const team = { key: "team:t1", name: "T", playerId: null, reclubUserId: null, teamId: "t1", whatsapp: null };
  assert.equal(paymentFor(team, [pay({ id: "c", team_id: "t1" })])?.id, "c");
});

test("financeSummary: net and margin are based on received payments, not potential income", () => {
  const s = financeSummary({ price: 90000, payerCount: 7, paidAmounts: Array(5).fill(90000), otherIncome: 0, expense: 480000 });
  assert.equal(s.income, 630000);
  assert.equal(s.received, 450000);
  assert.equal(s.unpaidCount, 2);
  assert.equal(s.unpaidAmount, 180000);
  assert.equal(s.net, -30000);
  assert.equal(s.marginPct, -7);
});

test("financeSummary: other income counts as received; no received income means no margin", () => {
  const s = financeSummary({ price: 90000, payerCount: 1, paidAmounts: [], otherIncome: 50000, expense: 0 });
  assert.equal(s.income, 140000);
  assert.equal(s.received, 50000);
  assert.equal(s.net, 50000);
  assert.equal(s.marginPct, 100);
  assert.equal(financeSummary({ price: 90000, payerCount: 3, paidAmounts: [], otherIncome: 0, expense: 100 }).marginPct, null);
  assert.equal(financeSummary({ price: 0, payerCount: 0, paidAmounts: [], otherIncome: 0, expense: 100 }).marginPct, null);
});

test("financeSummary: a free event has nobody unpaid", () => {
  const s = financeSummary({ price: 0, payerCount: 4, paidAmounts: [], otherIncome: 0, expense: 0 });
  assert.equal(s.unpaidCount, 0);
  assert.equal(s.unpaidAmount, 0);
});

test("paymentReminderWaLink: needs a valid number, message names event and amount", () => {
  assert.equal(paymentReminderWaLink({ phone: null, name: "Hanna", title: "Mabar", day: null, time: null, amount: "Rp90.000" }), null);
  const link = paymentReminderWaLink({ phone: "0812-3456-7890", name: "SJ", title: "Mabar with Coach Pagi", day: "Rabu, 18 Nov", time: "07:00", amount: "Rp90.000" });
  assert.ok(link.startsWith("https://wa.me/6281234567890?text="));
  const text = decodeURIComponent(link.split("text=")[1]);
  assert.match(text, /Halo SJ/);
  assert.match(text, /\*Mabar with Coach Pagi\*/);
  assert.match(text, /Rabu, 18 Nov · 07\.00 WIB/);
  assert.match(text, /Rp90\.000/);
});

test("isPaymentMethod", () => {
  assert.ok(isPaymentMethod("qris"));
  assert.ok(!isPaymentMethod("bitcoin"));
});
