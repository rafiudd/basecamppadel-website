import type { AiEventSession, AiHub, AiMatchDetail, AiMyMatch, AiSessionPlayer } from "@/lib/basecampAi";
import type { EventItem } from "@/lib/events";

/**
 * Sample data for /ai-demo (behind NEXT_PUBLIC_ACCOUNT_DEMO) — the same figures as the v3 design,
 * in the shape the Basecamp AI backend will fill (src/lib/basecampAi.ts). Never used on real pages.
 */

export const demoAiEvent: EventItem = {
  id: "demo-event",
  slug: "demo-mabar-with-coach",
  day: "RAB",
  date: "26",
  month: "NOV",
  year: "2026",
  dateFormatted: "Rabu, 26 Nov 2026",
  type: "mabar",
  status: "finished",
  statusLabel: "Selesai",
  title: "Mabar with Coach",
  subtitle: "Americano · semua level",
  venue: "Padel Hubz",
  court: "Court 2",
  venueFormatted: "Padel Hubz · Court 2",
  time: "19:00–21:00 WIB",
  price: "",
  slots: "16/16 pemain",
  aboutText: "Contoh event untuk pratinjau tab Rekaman & Analisis.",
  formatBoxes: [],
  availableTabs: ["info"],
  defaultTab: "info",
};

const players = (rows: [string, "A" | "B", "kanan" | "kiri", number, number, number, string, number, number, number, number, number, number][]): AiSessionPlayer[] =>
  rows.map(([name, team, position, x, y, rating, tag, shots, winners, unforcedErrors, shotAccuracyPct, distanceM, totalClips]) => ({
    id: `demo-${name.toLowerCase()}`,
    name,
    team,
    position,
    x,
    y,
    rating,
    tag,
    shots,
    winners,
    unforcedErrors,
    shotAccuracyPct,
    distanceM,
    totalClips,
    moments: [
      { time: "04:21", label: "Poin 6–4 · Smash Winner" },
      { time: "09:48", label: "Poin 11–8 · Rally 18 shots" },
    ],
  }));

const court = players([
  ["Rayhan", "A", "kiri", 34, 28, 8.4, "Finisher di net", 64, 8, 3, 91, 410, 13],
  ["Rifki", "A", "kanan", 24, 72, 8.1, "Minim error", 58, 5, 2, 89, 380, 10],
  ["Arya", "B", "kiri", 78, 70, 7.9, "Tukang smash", 61, 6, 6, 82, 430, 12],
  ["Bima", "B", "kanan", 66, 30, 7.2, "Pejuang baseline", 49, 3, 7, 80, 360, 8],
]);

const compare = [
  { label: "Points Won (%)", a: 58, b: 42 },
  { label: "Winners", a: 13, b: 9 },
  { label: "Unforced Errors", a: 5, b: 13 },
  { label: "Net Control (%)", a: 64, b: 36 },
];

export const demoAiSession: AiEventSession = {
  matches: [
    ["M1", "15–11"],
    ["M2", "10–14"],
    ["M3", "16–8"],
    ["M4", "12–13"],
  ].map(([label, score]) => ({ id: `demo-${label}`, label, score, players: court, compare, href: "/ai-demo/match" })),
  pricePerPlayer: null,
  pricePerSession: null,
};

const demoStats: AiMatchDetail["stats"] = [
  { key: "points_won", label: "Points Won", a: 58, b: 42, displayA: "58%", displayB: "42%", filterable: true },
  { key: "net_control", label: "Net Control", a: 64, b: 36, displayA: "64%", displayB: "36%", filterable: false },
  { key: "winners", label: "Winners", a: 13, b: 9, displayA: "13", displayB: "9", filterable: true },
  { key: "unforced_errors", label: "Unforced Errors", a: 5, b: 13, displayA: "5", displayB: "13", lowerIsBetter: true, filterable: true },
  { key: "shot_accuracy", label: "Shot Accuracy", a: 89, b: 81, displayA: "89%", displayB: "81%", filterable: false },
  { key: "service_points_won", label: "Service Points Won", a: 72, b: 61, displayA: "72%", displayB: "61%", filterable: true },
  { key: "return_points_won", label: "Return Points Won", a: 39, b: 28, displayA: "39%", displayB: "28%", filterable: true },
  { key: "smash_conversion", label: "Smash Conversion", a: 68, b: 42, displayA: "68%", displayB: "42%", filterable: true },
  { key: "lob_effectiveness", label: "Lob Effectiveness", a: 78, b: 54, displayA: "78%", displayB: "54%", filterable: true },
  { key: "distance_covered", label: "Distance Covered", a: 0.79, b: 0.79, displayA: "0.79 km", displayB: "0.79 km", filterable: false },
];

const momentRows: [string, string, string, "A" | "B", string, string[], boolean][] = [
  ["01:12", "Poin 2–1 · Smash Winner", "Rayhan", "A", "smash_conversion", ["points_won", "winners", "service_points_won", "smash_conversion"], true],
  ["02:45", "Poin 4–2 · Rally 18 shots", "Tim A menang · Error Bima", "A", "longest_rally", ["points_won", "unforced_errors", "return_points_won", "longest_rally", "lob_effectiveness"], true],
  ["04:02", "Poin 6–4 · Winner", "Arya", "B", "winners", ["points_won", "winners", "service_points_won"], true],
  ["05:30", "Poin 8–5 · Unforced Error", "Poin Tim A · Error Arya", "A", "unforced_errors", ["points_won", "unforced_errors", "return_points_won"], true],
  ["06:51", "Poin 10–7 · Smash Winner", "Rifki", "A", "smash_conversion", ["points_won", "winners", "service_points_won", "smash_conversion", "lob_effectiveness"], true],
  ["08:07", "Poin 11–9 · Winner", "Bima", "B", "winners", ["points_won", "winners", "return_points_won"], true],
  ["09:14", "Poin 13–10 · Rally 14 shots", "Rayhan", "A", "longest_rally", ["points_won", "winners", "service_points_won", "longest_rally"], true],
  ["10:25", "Match Point 15–11 · Winner", "Rayhan", "A", "winners", ["points_won", "winners", "return_points_won", "smash_conversion"], true],
];

export const demoAiMatch: AiMatchDetail = {
  id: "demo-M1",
  label: "Match 1",
  event: { title: "Mabar with Coach", date: "2026-11-26", href: "/ai-demo" },
  venue: "Padel Hubz, Court 2",
  timeRange: "20:12–20:24",
  teamA: ["Rayhan", "Rifki"],
  teamB: ["Arya", "Bima"],
  sets: [{ a: 15, b: 11 }],
  videoUrl: null,
  stats: demoStats,
  summaryTotals: {
    durationLabel: "12m",
    longestRallyShots: 18,
    avgRallyShots: 8.4,
    totalShots: 218,
    pointsPlayed: 26,
    pointsA: 15,
    pointsB: 11,
    scoreMode: "americano",
    scoreSource: "americano_ai",
  },
  teamHeatmaps: {
    A: [
      {
        id: "demo-rayhan",
        name: "Rayhan",
        shortName: "Rayhan",
        team: "A",
        position: "kiri",
        spots: [
          { x: 24, y: 58, weight: 0.92 },
          { x: 38, y: 67, weight: 0.95 },
          { x: 26, y: 80, weight: 0.72 },
          { x: 20, y: 92, weight: 0.94 },
        ],
        netPct: 44,
        distanceM: 410,
      },
      {
        id: "demo-rifki",
        name: "Rifki",
        shortName: "Rifki",
        team: "A",
        position: "kanan",
        spots: [
          { x: 78, y: 63, weight: 0.93 },
          { x: 56, y: 80, weight: 0.94 },
          { x: 72, y: 92, weight: 0.88 },
          { x: 80, y: 74, weight: 0.65 },
        ],
        netPct: 41,
        distanceM: 380,
      },
    ],
    B: [
      {
        id: "demo-arya",
        name: "Arya",
        shortName: "Arya",
        team: "B",
        position: "kiri",
        spots: [
          { x: 28, y: 86, weight: 0.92 },
          { x: 34, y: 66, weight: 0.74 },
          { x: 22, y: 76, weight: 0.68 },
        ],
        netPct: 31,
        distanceM: 430,
      },
      {
        id: "demo-bima",
        name: "Bima",
        shortName: "Bima",
        team: "B",
        position: "kanan",
        spots: [
          { x: 74, y: 88, weight: 0.94 },
          { x: 66, y: 74, weight: 0.76 },
          { x: 78, y: 62, weight: 0.58 },
        ],
        netPct: 26,
        distanceM: 360,
      },
    ],
  },
  moments: momentRows.map(([time, label, who, team, statKey, statKeys, key], idx) => {
    const [m, sec] = time.split(":").map(Number);
    return { id: `demo-pt-${idx + 1}`, pointNumber: idx + 1, time, startSec: m * 60 + sec, label, who, team, statKey, statKeys, key };
  }),
  me: {
    rating: 8.4,
    tag: "Finisher di net",
    sessionRank: 1,
    distanceM: 410,
    netPct: 44,
    winners: 8,
    unforcedErrors: 3,
    shotAccuracyPct: 91,
    note: "Kamu menyumbang 8 Winners dengan akurasi 91% dan cuma 3 Unforced Errors. Kontrol area net kiri kamu efektif banget membuka ruang poin buat tim.",
    noteByCoach: false,
  },
};

export const demoAiHub: AiHub = {
  live: [{ id: "demo-live", court: "Court 2", venue: "Padel Hubz", scoreLine: "Tim A 6-2 vs Tim B 4-3" }],
  sessions: (
    [
      ["2026-11-26", "mabar", "Mabar with Coach", "Padel Hubz", "Court 2 · 16 pemain", ["6–4", "3–6", "6–2", "5–7"], true],
      ["2026-11-25", "kelas", "Kelas Bandeja Dasar", "Padel Hubz", "Court 1 · 8 pemain", ["6–3", "4–6"], true],
      ["2026-11-24", "mabar", "Mabar Pagi", "East Padel House", "12 pemain", ["6–1", "6–4", "2–6"], true],
      ["2026-11-23", "liga", "Liga Basecamp · Fase grup", "Padel Hubz", "16 tim", ["12 match"], false],
      ["2026-11-22", "mabar", "Mabar Malam Minggu", "Padel Hubz", "Court 3 · 16 pemain", ["6–4", "6–5", "4–6", "6–2"], true],
    ] as [string, AiHub["sessions"][number]["kind"], string, string, string, string[], boolean][]
  ).map(([date, kind, title, venue, meta, scores, ready], i) => ({ id: `demo-s${i}`, date, kind, title, venue, meta, scores, ready, href: "/ai-demo" })),
  clips: [
    ["Rally 24 pukulan", "Mabar · 24 Nov"],
    ["Smash x3 keluar lapangan", "Liga · Grup B"],
    ["Penyelamatan back wall", "Kelas · 25 Nov"],
    ["Lob winner", "Mabar · 26 Nov"],
    ["Volley tektok di net", "Mabar · 22 Nov"],
    ["Bandeja + smash", "Liga · Grup A"],
    ["Comeback 0–40", "Mabar · 24 Nov"],
    ["Chiquita winner", "Kelas · 25 Nov"],
  ].map(([title, meta], i) => ({ id: `demo-clip${i}`, title, meta, href: "/ai-demo/match" })),
};

export const demoAiMyMatches: AiMyMatch[] = [
  { id: "demo-my1", rating: 8.1, vs: "vs Arya / Bima", date: "2026-11-26", href: "/ai-demo/match" },
  { id: "demo-my2", rating: 8.5, vs: "vs Yoga / Fikri", date: "2026-11-19", href: "/ai-demo/match" },
  { id: "demo-my3", rating: 7.6, vs: "vs Tegar / Ilham", date: "2026-11-10", href: "/ai-demo/match" },
];
