// Run: npm test  (node --test with TypeScript type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDaysIso, defaultDuplicateDate, durationFromTimes, durationOrError, duplicatePrep } from "../src/lib/eventDuplicate.ts";
import { EMPTY_PREP } from "../src/lib/eventPrep.ts";

const SOURCE = {
  ...EMPTY_PREP,
  venue_booked: true,
  venue_booking_no: "B-123",
  venue_booking_name: "Rayhan",
  venue_remind_payment: true,
  venue_dp_amount: 100000,
  coach_id: "coach-ido",
  coach_rate: 100000,
  coach_hours: 3,
  coach_sent_at: "2026-11-16T14:00:00.000Z",
  coach_confirmed_at: "2026-11-16T14:12:00.000Z",
  items: [
    { id: "a", label: "Banner", done: true, pic: "Rayhan" },
    { id: "b", label: "Bola · 3 kaleng", done: false, pic: "" },
  ],
};

test("addDaysIso: crosses month and year ends", () => {
  assert.equal(addDaysIso("2026-11-18", 7), "2026-11-25");
  assert.equal(addDaysIso("2026-11-28", 7), "2026-12-05");
  assert.equal(addDaysIso("2026-12-29", 7), "2027-01-05");
});

test("defaultDuplicateDate: one week later, empty without a source date", () => {
  assert.equal(defaultDuplicateDate("2026-11-18"), "2026-11-25");
  assert.equal(defaultDuplicateDate(null), "");
});

test("durationFromTimes: hours between start and end, null when not after", () => {
  assert.equal(durationFromTimes("07:00", "09:00"), 2);
  assert.equal(durationFromTimes("07:00:00", "08:30"), 1.5);
  assert.equal(durationFromTimes("09:00", "09:00"), null);
  assert.equal(durationFromTimes("20:00", "01:00"), null);
});

test("durationOrError: whole half hours only, end after start", () => {
  assert.deepEqual(durationOrError("07:00", "09:00"), { hours: 2 });
  assert.deepEqual(durationOrError("14:23", "15:53"), { hours: 1.5 });
  assert.ok("error" in durationOrError("14:23", "16:30"));
  assert.ok("error" in durationOrError("09:00", "08:00"));
});

test("duplicatePrep: venue always starts over as not booked", () => {
  const p = duplicatePrep(SOURCE, { coach: true, items: true }, 120000);
  assert.equal(p.venue_booked, false);
  assert.equal(p.venue_booking_no, "");
  assert.equal(p.venue_booking_name, "");
  assert.equal(p.venue_remind_payment, false);
  assert.equal(p.venue_dp_amount, 0);
});

test("duplicatePrep: kept coach must confirm again and takes the current rate", () => {
  const p = duplicatePrep(SOURCE, { coach: true, items: false }, 120000);
  assert.equal(p.coach_id, "coach-ido");
  assert.equal(p.coach_rate, 120000);
  assert.equal(p.coach_hours, 3);
  assert.equal(p.coach_sent_at, null);
  assert.equal(p.coach_confirmed_at, null);
});

test("duplicatePrep: unticked coach leaves the copy without one", () => {
  const p = duplicatePrep(SOURCE, { coach: false, items: false }, 120000);
  assert.equal(p.coach_id, null);
  assert.equal(p.coach_rate, 0);
  assert.equal(p.coach_needed, true);
});

test("duplicatePrep: an event without a coach stays that way", () => {
  const p = duplicatePrep({ ...SOURCE, coach_needed: false, coach_id: null }, { coach: true, items: false }, 0);
  assert.equal(p.coach_needed, false);
  assert.equal(p.coach_id, null);
});

test("duplicatePrep: checklist keeps labels and PIC, all items open, new ids", () => {
  const p = duplicatePrep(SOURCE, { coach: false, items: true }, 0);
  assert.deepEqual(p.items.map((i) => [i.label, i.pic, i.done]), [["Banner", "Rayhan", false], ["Bola · 3 kaleng", "", false]]);
  assert.ok(p.items.every((i) => i.id && !["a", "b"].includes(i.id)));
  assert.deepEqual(duplicatePrep(SOURCE, { coach: false, items: false }, 0).items, []);
});
