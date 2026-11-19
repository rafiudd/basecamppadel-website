// Run: npm test  (node --test with TypeScript type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_PREP, MAX_PREP_ITEMS, coachConfirmMessage, coachConfirmWaLink, mergePostedPrep, normalizePrep, prepStatus, venueSummary, coachFee, rentalEstimate, toCoachOption, prepContext } from "../src/lib/eventPrep.ts";

const NOW = "2026-11-18T10:00:00.000Z";
const EARLIER = "2026-11-16T14:12:00.000Z";
const item = (label, done, pic = "") => ({ id: label, label, done, pic });

test("normalizePrep: missing or junk input gives the empty prep", () => {
  assert.deepEqual(normalizePrep(undefined), EMPTY_PREP);
  assert.deepEqual(normalizePrep(null), EMPTY_PREP);
  assert.deepEqual(normalizePrep("x"), EMPTY_PREP);
});

test("normalizePrep: cleans types, money and items", () => {
  const p = normalizePrep({
    venue_booked: "yes",
    coach_id: "  ",
    coach_confirmed_at: "not a date",
    items: [{ label: "  Banner  ", done: true, pic: " Rayhan " }, { label: "" }, "junk"],
  });
  assert.equal(p.venue_booked, false);
  assert.equal(p.coach_id, null);
  assert.equal(p.coach_confirmed_at, null);
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].label, "Banner");
  assert.equal(p.items[0].pic, "Rayhan");
  assert.ok(p.items[0].id);
});

test("normalizePrep: caps the checklist", () => {
  const items = Array.from({ length: MAX_PREP_ITEMS + 5 }, (_, i) => ({ label: `a${i}` }));
  assert.equal(normalizePrep({ items }).items.length, MAX_PREP_ITEMS);
});

test("prepStatus: an untouched event is 0/3 with one issue per part", () => {
  const s = prepStatus(EMPTY_PREP);
  assert.equal(s.readyCount, 0);
  assert.equal(s.total, 3);
  assert.deepEqual(s.issues, ["Venue belum booked", "Coach belum dipilih", "Alat belum diisi"]);
});

test("prepStatus: coach counts only once confirmed, or when not needed", () => {
  const base = { ...EMPTY_PREP, venue_booked: true, items: [item("Bola", true)] };
  assert.equal(prepStatus({ ...base, coach_id: "c1" }).ready.coach, false);
  assert.deepEqual(prepStatus({ ...base, coach_id: "c1" }).issues, ["Coach belum konfirmasi"]);
  assert.equal(prepStatus({ ...base, coach_id: "c1", coach_confirmed_at: NOW }).readyCount, 3);
  assert.equal(prepStatus({ ...base, coach_needed: false }).readyCount, 3);
});

test("prepStatus: open items are named", () => {
  const s = prepStatus({ ...EMPTY_PREP, items: [item("Banner", true), item("TV", false), item("Raket", false)] });
  assert.equal(s.ready.items, false);
  assert.ok(s.issues.includes("Alat belum siap: TV, Raket"));
});

test("mergePostedPrep: new confirmation is stamped by the server, an old one keeps its time", () => {
  const posted = { ...EMPTY_PREP, coach_id: "c1", coach_confirmed_at: "2000-01-01T00:00:00.000Z" };
  assert.equal(mergePostedPrep(posted, null, NOW, 0).coach_confirmed_at, NOW);
  const before = { ...EMPTY_PREP, coach_id: "c1", coach_confirmed_at: EARLIER, coach_sent_at: EARLIER };
  const merged = mergePostedPrep(posted, before, NOW, 0);
  assert.equal(merged.coach_confirmed_at, EARLIER);
  assert.equal(merged.coach_sent_at, EARLIER);
});

test("mergePostedPrep: switching coach clears sent and confirmed; the browser can't set sent", () => {
  const before = { ...EMPTY_PREP, coach_id: "c1", coach_confirmed_at: EARLIER, coach_sent_at: EARLIER };
  const merged = mergePostedPrep({ ...EMPTY_PREP, coach_id: "c2", coach_confirmed_at: null, coach_sent_at: NOW }, before, NOW, 0);
  assert.equal(merged.coach_sent_at, null);
  assert.equal(merged.coach_confirmed_at, null);
  assert.equal(mergePostedPrep({ ...EMPTY_PREP, coach_id: "c1", coach_sent_at: NOW }, null, NOW, 0).coach_sent_at, null);
});

test("mergePostedPrep: no coach means no confirmation", () => {
  assert.equal(mergePostedPrep({ ...EMPTY_PREP, coach_confirmed_at: NOW }, null, NOW, 0).coach_confirmed_at, null);
});

test("coachConfirmMessage: includes the schedule, skips what is missing", () => {
  const full = coachConfirmMessage({ coachName: "Ido", title: "Mabar Pagi", day: "Rabu, 18 Nov", time: "07:00", durationHours: 2, venue: "Padel Hubz" });
  assert.match(full, /Halo Coach Ido/);
  assert.match(full, /\*Mabar Pagi\*/);
  assert.match(full, /Rabu, 18 Nov · 07\.00 WIB · 2 jam/);
  assert.match(full, /Padel Hubz/);
  const bare = coachConfirmMessage({ coachName: "Ido", title: "Mabar", day: null, time: null, durationHours: 2, venue: null });
  assert.doesNotMatch(bare, /null|WIB/);
});

test("venueSummary: venue, courts and start–end time; missing parts are left out", () => {
  assert.equal(venueSummary({ venue: "Padel Hubz", courts: ["Court 1"], startTime: "07:00:00", durationHours: 2 }), "Padel Hubz · Court 1 · 07.00–09.00");
  assert.equal(venueSummary({ venue: "Cove", courts: ["Court 1", "Court 2"], startTime: "19:30", durationHours: 1.5 }), "Cove · Court 1, Court 2 · 19.30–21.00");
  assert.equal(venueSummary({ venue: "Cove", courts: [], startTime: null, durationHours: 2 }), "Cove");
  assert.equal(venueSummary({ venue: "Cove", courts: [], startTime: "23:00", durationHours: 3 }), "Cove · 23.00–24.00");
  assert.equal(venueSummary({ venue: null, courts: ["Court 1"], startTime: "07:00", durationHours: 2 }), null);
});

test("mergePostedPrep: the coach rate is the server's, kept for the same coach, refreshed on a new one", () => {
  // browser-sent rate is ignored; a new pick takes the coach's current rate
  assert.equal(mergePostedPrep({ ...EMPTY_PREP, coach_id: "c1", coach_rate: 1 }, null, NOW, 125000).coach_rate, 125000);
  // same coach keeps the rate it was booked at, even if the coach's rate changed since
  const before = { ...EMPTY_PREP, coach_id: "c1", coach_rate: 100000 };
  assert.equal(mergePostedPrep({ ...EMPTY_PREP, coach_id: "c1" }, before, NOW, 150000).coach_rate, 100000);
  // switching coach takes the new coach's rate; no coach = no rate
  assert.equal(mergePostedPrep({ ...EMPTY_PREP, coach_id: "c2" }, before, NOW, 150000).coach_rate, 150000);
  assert.equal(mergePostedPrep({ ...EMPTY_PREP, coach_id: null }, before, NOW, 150000).coach_rate, 0);
});

test("coachFee: rate × typed whole hours, else the event duration rounded", () => {
  assert.deepEqual(coachFee({ coach_rate: 125000, coach_hours: 0 }, 2), { hours: 2, total: 250000 });
  assert.deepEqual(coachFee({ coach_rate: 125000, coach_hours: 3 }, 2), { hours: 3, total: 375000 });
  assert.deepEqual(coachFee({ coach_rate: 100000, coach_hours: 0 }, 1.5), { hours: 2, total: 200000 });
  assert.equal(normalizePrep({ coach_hours: "1.3" }).coach_hours, 1);
  assert.equal(normalizePrep({ coach_hours: "2.6" }).coach_hours, 3);
  assert.equal(normalizePrep({ coach_hours: 99, coach_rate: -5 }).coach_hours, 24);
  assert.equal(normalizePrep({ coach_rate: -5 }).coach_rate, 0);
});

test("normalizePrep: payment reminder is an explicit opt-in", () => {
  assert.equal(normalizePrep({}).venue_remind_payment, false);
  assert.equal(normalizePrep({ venue_remind_payment: "yes" }).venue_remind_payment, false);
  assert.equal(normalizePrep({ venue_remind_payment: true }).venue_remind_payment, true);
});

test("normalizePrep: DP is whole rupiah, never negative", () => {
  assert.equal(normalizePrep({ venue_dp_amount: "100000.4" }).venue_dp_amount, 100000);
  assert.equal(normalizePrep({ venue_dp_amount: -5 }).venue_dp_amount, 0);
});

test("rentalEstimate: court prices over the event's hours; null while date, time or courts are missing", () => {
  const ev = { event_date: "2026-11-21", start_time: "16:00:00", duration_hours: 2 }; // a Saturday
  const courts = [{ id: "c1", price_per_hour: 200000 }, { id: "c2", price_per_hour: 200000 }];
  // Saturday 17:00 on court 1 costs more
  const rates = [{ court_id: "c1", day_of_week: 6, hour: 17, price_per_hour: 300000 }];
  assert.equal(rentalEstimate(ev, courts, rates), 900000);
  assert.equal(rentalEstimate(ev, [{ id: "c1", price_per_hour: 0 }], []), 0);
  assert.equal(rentalEstimate({ ...ev, start_time: null }, courts, rates), null);
  assert.equal(rentalEstimate({ ...ev, event_date: null }, courts, rates), null);
  assert.equal(rentalEstimate(ev, [], rates), null);
});

test("toCoachOption: WhatsApp presence and rate", () => {
  assert.deepEqual(toCoachOption({ id: "c1", name: "Ido", whatsapp: " ", rate_per_hour: null }), { id: "c1", name: "Ido", hasWhatsapp: false, whatsapp: null, ratePerHour: 0 });
  assert.deepEqual(toCoachOption({ id: "c1", name: "Ido", whatsapp: "6281234567890", rate_per_hour: 125000 }), { id: "c1", name: "Ido", hasWhatsapp: true, whatsapp: "6281234567890", ratePerHour: 125000 });
});

test("coachConfirmWaLink: builds valid wa.me url with encoded message", () => {
  const link = coachConfirmWaLink({
    phone: "08985527665",
    coachName: "Ido",
    title: "Mabar",
    day: "Rabu, 18 Nov",
    time: "07:00",
    durationHours: 2,
    venue: "Padel Hubz",
  });
  assert.ok(link?.startsWith("https://wa.me/628985527665?text="));
  assert.ok(link?.includes("Halo%20Coach%20Ido"));
});

test("prepContext: summary, hours, rental and venue link from the event's details", () => {
  const ctx = prepContext({
    venueId: "v1",
    venueName: "Padel Hubz",
    courts: [{ id: "c1", name: "1", price_per_hour: 200000 }],
    hourRates: [],
    eventDate: "2026-11-21",
    startTime: "07:00",
    durationHours: 2,
  });
  assert.deepEqual(ctx, { venueSummary: "Padel Hubz · Court 1 · 07.00–09.00", eventHours: 2, rentalCost: 400000, venueHref: "/admin/venues/v1" });
  const empty = prepContext({ venueId: null, venueName: null, courts: [], hourRates: [], eventDate: null, startTime: null, durationHours: 0 });
  assert.deepEqual(empty, { venueSummary: null, eventHours: 2, rentalCost: null, venueHref: null });
});
