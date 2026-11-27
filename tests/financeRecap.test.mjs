// Run: npm test  (node --test with TypeScript type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMonthRecap, monthBounds, monthLabel, monthName, monthYear, recapHref, shortDate, monthWeeks, parseMonth, shiftMonth, shortRupiah, sortRecapRows, toMonth } from "../src/lib/financeRecap.ts";

const ev = (over) => ({ id: "e", href: "/x", title: "Mabar", date: "2026-11-02", venue: null, type: "mabar", payers: 7, income: 630000, expense: 480000, net: 150000, unpaidCount: 0, unpaidAmount: 0, ...over });

test("parseMonth: valid YYYY-MM, else the fallback", () => {
  assert.equal(parseMonth("2026-10", "2026-11"), "2026-10");
  assert.equal(parseMonth("2026-13", "2026-11"), "2026-11");
  assert.equal(parseMonth("nov", "2026-11"), "2026-11");
  assert.equal(parseMonth(undefined, "2026-11"), "2026-11");
});

test("shiftMonth crosses years; monthBounds knows month lengths", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.deepEqual(monthBounds("2026-11"), { start: "2026-11-01", end: "2026-11-30" });
  assert.deepEqual(monthBounds("2028-02"), { start: "2028-02-01", end: "2028-02-29" });
  assert.equal(monthLabel("2026-11"), "November 2026");
  assert.equal(monthName("2026-08"), "Agustus");
  assert.equal(shortDate("2026-11-05"), "5 Nov");
});

test("monthWeeks: 1–7, 8–14, 15–21, 22–end", () => {
  assert.deepEqual(monthWeeks("2026-11").map((w) => w.label), ["1–7 Nov", "8–14 Nov", "15–21 Nov", "22–30 Nov"]);
  assert.equal(monthWeeks("2026-02").at(-1).to, 28);
});

test("buildMonthRecap: totals, unpaid, change vs last month", () => {
  const r = buildMonthRecap(
    "2026-11",
    [
      ev({ id: "a", date: "2026-11-02" }),
      ev({ id: "b", date: "2026-11-08", type: "kompetisi", payers: 16, income: 3200000, expense: 2150000, net: 1050000 }),
      ev({ id: "c", date: "2026-11-18", unpaidCount: 2, unpaidAmount: 180000 }),
    ],
    2000000,
  );
  assert.equal(r.income, 4460000);
  assert.equal(r.expense, 3110000);
  assert.equal(r.net, 1350000);
  assert.equal(r.marginPct, 30);
  assert.equal(r.incomeChangePct, 123);
  assert.equal(r.unpaidAmount, 180000);
  assert.equal(r.unpaidPlayers, 2);
  assert.equal(r.unpaidEvents, 1);
  assert.deepEqual(r.weeks.map((w) => [w.income, w.events]), [[630000, 1], [3200000, 1], [630000, 1], [0, 0]]);
  assert.deepEqual(r.byType.map((t) => [t.label, t.events, t.income, t.net]), [["Kompetisi", 1, 3200000, 1050000], ["Mabar", 2, 1260000, 300000]]);
});

test("buildMonthRecap: kelas is its own type", () => {
  const r = buildMonthRecap("2026-11", [ev({ id: "a" }), ev({ id: "k", type: "kelas", income: 1200000, net: 260000 })], 0);
  assert.deepEqual(r.byType.map((t) => [t.label, t.income]), [["Kelas", 1200000], ["Mabar", 630000]]);
});

test("buildMonthRecap: no events, no previous income", () => {
  const r = buildMonthRecap("2026-11", [], 0);
  assert.equal(r.income, 0);
  assert.equal(r.marginPct, null);
  assert.equal(r.incomeChangePct, null);
  assert.deepEqual(r.byType, []);
});

test("shortRupiah: chart labels", () => {
  assert.equal(shortRupiah(1830000), "Rp1,83 jt");
  assert.equal(shortRupiah(9360000), "Rp9,36 jt");
  assert.equal(shortRupiah(450000), "Rp450 rb");
  assert.equal(shortRupiah(0), "Rp0");
});

test("sortRecapRows: by column both ways, ties by date", () => {
  const rows = [ev({ id: "a", date: "2026-11-09", net: 100 }), ev({ id: "b", date: "2026-11-02", net: 300 }), ev({ id: "c", date: "2026-11-05", net: 100 })];
  assert.deepEqual(sortRecapRows(rows, "date", 1).map((e) => e.id), ["b", "c", "a"]);
  assert.deepEqual(sortRecapRows(rows, "net", -1).map((e) => e.id), ["b", "c", "a"]);
  assert.deepEqual(sortRecapRows(rows, "net", 1).map((e) => e.id), ["c", "a", "b"]);
  assert.deepEqual(rows.map((e) => e.id), ["a", "b", "c"]);
});

test("monthYear / toMonth: year of a month key, and a key from year + 0-based month", () => {
  assert.equal(monthYear("2026-11"), 2026);
  assert.equal(toMonth(2026, 10), "2026-11");
  assert.equal(toMonth(2027, 0), "2027-01");
});

test("recapHref: the recap on a month, or this month without one", () => {
  assert.equal(recapHref("2026-11"), "/admin/keuangan?month=2026-11");
  assert.equal(recapHref(), "/admin/keuangan");
});
