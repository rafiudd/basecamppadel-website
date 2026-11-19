import test from "node:test";
import assert from "node:assert/strict";
import {
  buildReclubPlayerProfiles,
  computeReclubStats,
  daysBetweenDates,
  findSimilarReclubMatches,
} from "../src/lib/reclubArchive.ts";

test("daysBetweenDates: computes whole day difference", () => {
  assert.equal(daysBetweenDates("2026-10-19", "2026-11-16"), 28);
  assert.equal(daysBetweenDates("2026-11-16", "2026-11-16"), 0);
});

test("buildReclubPlayerProfiles: aggregates confirmed meets, ignores non-confirmed, computes retention", () => {
  const rows = [
    {
      meet_code: "M1",
      meet_date: "2026-10-01",
      meet_time: "07:00",
      meet_name: "Mabar Pagi",
      venue_name: "Padel Hubz",
      reclub_user_id: 101,
      name: "Bima Saputra",
      username: "bimasp",
      gender: "M",
      image_url: null,
      status: "confirmed",
    },
    {
      meet_code: "M2",
      meet_date: "2026-10-15",
      meet_time: "07:00",
      meet_name: "Mabar Pagi 2",
      venue_name: "East Padel House",
      reclub_user_id: 101,
      name: "Bima Saputra",
      username: "bimasp",
      gender: "M",
      image_url: "https://example.com/bima.jpg",
      status: "confirmed",
    },
    {
      meet_code: "M3",
      meet_date: "2026-10-05",
      meet_time: "19:00",
      meet_name: "Mabar Malam",
      venue_name: "Cove Padel",
      reclub_user_id: 102,
      name: "Laras",
      username: "laras_",
      gender: "F",
      image_url: null,
      status: "confirmed",
    },
    {
      meet_code: "M3",
      meet_date: "2026-10-05",
      meet_time: "19:00",
      meet_name: "Mabar Malam",
      venue_name: "Cove Padel",
      reclub_user_id: 103,
      name: "Waitlist Only",
      username: "wait",
      gender: null,
      image_url: null,
      status: "waitlisted",
    },
  ];

  const profiles = buildReclubPlayerProfiles(rows, "2026-11-19");
  assert.equal(profiles.length, 2);

  const bima = profiles.find((p) => p.reclubUserId === 101);
  assert.ok(bima);
  assert.equal(bima.meetCount, 2);
  assert.equal(bima.firstMeetDate, "2026-10-01");
  assert.equal(bima.lastMeetDate, "2026-10-15");
  assert.equal(bima.lastMeetName, "Mabar Pagi 2 · East Padel House");
  assert.equal(bima.returnedWithin30Days, true);
  assert.equal(bima.imageUrl, "https://example.com/bima.jpg");

  const laras = profiles.find((p) => p.reclubUserId === 102);
  assert.ok(laras);
  assert.equal(laras.meetCount, 1);
  assert.equal(laras.returnedWithin30Days, false);
  assert.equal(laras.daysSinceLast, 45);
});

test("findSimilarReclubMatches & computeReclubStats: finds lookalikes and respects dismissals", () => {
  const profiles = buildReclubPlayerProfiles(
    [
      {
        meet_code: "M1",
        meet_date: "2026-10-01",
        meet_time: "07:00",
        meet_name: "Mabar",
        venue_name: "Padel Hubz",
        reclub_user_id: 201,
        name: "Erick K.",
        username: "erickk",
        gender: "M",
        image_url: null,
        status: "confirmed",
      },
      {
        meet_code: "M1",
        meet_date: "2026-10-01",
        meet_time: "07:00",
        meet_name: "Mabar",
        venue_name: "Padel Hubz",
        reclub_user_id: 202,
        name: "Nadia Putri",
        username: "nadiaput",
        gender: "F",
        image_url: null,
        status: "confirmed",
      },
      {
        meet_code: "M1",
        meet_date: "2026-10-01",
        meet_time: "07:00",
        meet_name: "Mabar",
        venue_name: "Padel Hubz",
        reclub_user_id: 203,
        name: "Antik",
        username: "antik",
        gender: "F",
        image_url: null,
        status: "confirmed",
      },
    ],
    "2026-11-19",
  );

  const players = [
    { id: "p1", name: "Erick KS", gender: "M", reclub_user_id: null },
    { id: "p2", name: "Nadia", gender: "F", reclub_user_id: null },
    { id: "p3", name: "Antik", gender: "F", reclub_user_id: 203 },
  ];

  // Dismiss Nadia Putri <-> Nadia
  const dismissals = [{ reclub_user_id: 202, player_id: "p2" }];
  const similar = findSimilarReclubMatches(profiles, players, dismissals);
  assert.equal(similar.length, 1);
  assert.equal(similar[0].reclub.reclubUserId, 201);
  assert.equal(similar[0].player.id, "p1");

  const stats = computeReclubStats(profiles, players, similar, "2026-11-19");
  assert.equal(stats.totalUnique, 3);
  assert.equal(stats.linkedCount, 1);
  assert.equal(stats.linkedPct, 33);
  assert.equal(stats.newNotInWebCount, 1); // 202 (dismissed) is not linked and not in similar
});
