// Run: npm test  (node --test with TypeScript type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { classScheduleFinance } from "../src/lib/classFinance.ts";

const base = {
  price: 300000,
  statuses: ["paid", "paid", "pending", "cancelled", "refunded"],
  totalSessions: 2,
  durationMinutes: 90,
  courts: [{ basePricePerHour: 200000, rates: [] }],
  coach: { name: "Reyhan", ratePerHour: 100000 },
  lines: [],
};

test("participants: cancelled and refunded owe nothing; pending is unpaid", () => {
  const f = classScheduleFinance(base);
  assert.equal(f.payers, 3);
  assert.equal(f.summary.income, 900000);
  assert.equal(f.summary.received, 600000);
  assert.equal(f.summary.net, 300000);
  assert.equal(f.summary.unpaidCount, 1);
  assert.equal(f.summary.unpaidAmount, 300000);
  assert.equal(f.autoIncome.amount, 600000);
  assert.match(f.autoIncome.label, /2 dari 3 peserta/);
});

test("structured schedule: rental per session date, coach fee over all hours", () => {
  const f = classScheduleFinance({ ...base, sessionDates: ["2026-11-28", "2026-12-05"], startTime: "08:00", endTime: "09:30" });
  assert.deepEqual(f.autoExpenses.map((l) => l.amount), [600000, 300000]); // 2 × 1.5 h × 200k; 3 h × 100k
  assert.match(f.autoExpenses[0].label, /1 court × 2 sesi × 1.5 jam/);
  assert.equal(f.summary.expense, 900000);
  assert.equal(f.noCourtData, false);
});

test("older schedule: no rental line, coach fee from the class duration", () => {
  const f = classScheduleFinance(base);
  assert.deepEqual(f.autoExpenses.map((l) => l.amount), [300000]);
  assert.equal(f.noCourtData, true);
});

test("manual lines and no coach", () => {
  const f = classScheduleFinance({
    ...base,
    coach: null,
    lines: [
      { id: "1", type: "expense", label: "Bola", amount: 50000 },
      { id: "2", type: "income", label: "Sewa raket", amount: 20000 },
    ],
  });
  assert.equal(f.summary.expense, 50000);
  assert.equal(f.summary.income, 920000);
  assert.equal(f.summary.received, 620000);
  assert.equal(f.summary.net, 570000);
});
