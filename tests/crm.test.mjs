import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyTimeSlot,
  determineCrmStage,
  dominantTimeSlot,
  nextStepRecommendation,
  pinLabelForLevel,
} from "../src/lib/crm.ts";

test("classifyTimeSlot: pagi (<11), sore (11-17), malam (>=18)", () => {
  assert.equal(classifyTimeSlot("07:00"), "pagi");
  assert.equal(classifyTimeSlot("10:59"), "pagi");
  assert.equal(classifyTimeSlot("11:00"), "sore");
  assert.equal(classifyTimeSlot("15:30"), "sore");
  assert.equal(classifyTimeSlot("18:00"), "malam");
  assert.equal(classifyTimeSlot("21:00"), "malam");
  assert.equal(classifyTimeSlot(null), null);
});

test("dominantTimeSlot: picks most frequent slot", () => {
  assert.equal(dominantTimeSlot(["07:00", "08:00", "19:00"]), "pagi");
  assert.equal(dominantTimeSlot(["19:00", "20:00", "07:00"]), "malam");
  assert.equal(dominantTimeSlot([]), null);
});

test("pinLabelForLevel & determineCrmStage: maps pin and mabar counts to funnel stage", () => {
  assert.equal(pinLabelForLevel("Rookie"), "Pin Putih");
  assert.equal(pinLabelForLevel("Beginner"), "Pin Kuning");
  assert.equal(pinLabelForLevel("Unrated"), null);

  assert.equal(determineCrmStage({ pinName: null, mabarCount: 0 }), "new_reclub");
  assert.equal(determineCrmStage({ pinName: null, mabarCount: 2 }), "mabar_coach");
  assert.equal(determineCrmStage({ pinName: null, mabarCount: 3 }), "ready_battle");
  assert.equal(determineCrmStage({ pinName: "Pin Kuning", mabarCount: 1 }), "has_pin");
});

test("nextStepRecommendation: produces actionable Indonesian copy", () => {
  assert.match(
    nextStepRecommendation({ stage: "mabar_coach", mabarCount: 2, pinName: null }),
    /1× Mabar with Coach lagi/,
  );
  assert.match(
    nextStepRecommendation({ stage: "has_pin", mabarCount: 5, pinName: "Pin Biru" }),
    /Pin Biru/,
  );
});
