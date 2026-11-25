// Run: npm test  (node --test with TypeScript type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, addMinutesHHMM, checkSchedule, sessionDatesLabel, sessionHours, timeRangeLabel } from "../src/lib/classSchedule.ts";
import { formatScheduleFriendly } from "../src/lib/kelasRules.ts";

test("sessionDatesLabel: same weekday, like the form's examples", () => {
  assert.equal(sessionDatesLabel(["2026-10-31"]), "Sab, 31 Okt");
  assert.equal(sessionDatesLabel(["2026-11-07", "2026-10-31"]), "Sab, 31 Okt & 7 Nov");
  assert.equal(sessionDatesLabel(["2026-11-07", "2026-11-14", "2026-11-21", "2026-11-28"]), "Sab, 7, 14, 21 & 28 Nov");
  assert.equal(sessionDatesLabel(["2026-10-24", "2026-10-31", "2026-11-07"]), "Sab, 24, 31 Okt & 7 Nov");
});

test("sessionDatesLabel: mixed weekdays name each day", () => {
  assert.equal(sessionDatesLabel(["2026-10-31", "2026-11-04", "2026-11-07"]), "Sab 31 Okt, Rab 4 Nov & Sab 7 Nov");
});

test("labels stay readable by formatScheduleFriendly", () => {
  assert.equal(formatScheduleFriendly(sessionDatesLabel(["2026-11-07", "2026-11-14"]), timeRangeLabel("09:00", "10:30")), "Sabtu pagi");
  assert.equal(formatScheduleFriendly(sessionDatesLabel(["2026-11-04"]), timeRangeLabel("19:00", "20:30")), "Rabu malam");
});

test("time helpers", () => {
  assert.equal(timeRangeLabel("09:00", "10:30"), "09.00–10.30");
  assert.equal(addMinutesHHMM("09:00", 90), "10:30");
  assert.equal(addMinutesHHMM("23:00", 120), "23:59");
  assert.equal(sessionHours("09:00", "10:30"), 1.5);
  assert.equal(addDays("2026-11-28", 7), "2026-12-05");
});

test("checkSchedule: count, validity, duplicates, times", () => {
  const ok = { dates: ["2026-11-14", "2026-11-07"], startTime: "09:00", endTime: "10:30" };
  assert.deepEqual(checkSchedule(ok, 2), { dates: ["2026-11-07", "2026-11-14"], startDate: "2026-11-07", datesLabel: "Sab, 7 & 14 Nov", timeRange: "09.00–10.30" });
  assert.match(checkSchedule({ ...ok, dates: ["2026-11-07"] }, 2).error, /2 tanggal/);
  assert.match(checkSchedule({ ...ok, dates: ["2026-11-07", "2026-11-07"] }, 2).error, /sama/);
  assert.match(checkSchedule({ ...ok, dates: ["2026-11-07", "2026-13-01"] }, 2).error, /tidak valid/);
  assert.match(checkSchedule({ ...ok, endTime: "08:00" }, 2).error, /setelah/);
  assert.match(checkSchedule({ ...ok, startTime: "" }, 2).error, /jam mulai/);
});
