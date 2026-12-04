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

const players = (rows: [string, "A" | "B", "kanan" | "kiri", number, number, number, string, number, number, number, number][]): AiSessionPlayer[] =>
  rows.map(([name, team, position, x, y, rating, tag, shots, winners, distanceM, totalClips]) => ({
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
    distanceM,
    totalClips,
    moments: [
      { time: "04:21", label: "Smash winner" },
      { time: "09:48", label: "Keluar dari back wall" },
    ],
  }));

const court = players([
  ["Rafi", "A", "kanan", 24, 72, 8.1, "Jago back wall", 64, 7, 310, 13],
  ["Dimas", "A", "kiri", 34, 28, 7.6, "Pengatur tempo", 58, 4, 270, 10],
  ["Arya", "B", "kanan", 66, 30, 8.4, "Tukang smash", 61, 9, 330, 15],
  ["Bima", "B", "kiri", 78, 70, 6.9, "Raja net", 49, 3, 240, 8],
]);

const compare = [
  { label: "Poin menang", a: 24, b: 21 },
  { label: "Smash", a: 4, b: 7 },
  { label: "Rally > 10 pukulan", a: 9, b: 5 },
];

export const demoAiSession: AiEventSession = {
  matches: [
    ["M1", "6–4"],
    ["M2", "3–6"],
    ["M3", "6–2"],
    ["M4", "5–7"],
  ].map(([label, score]) => ({ id: `demo-${label}`, label, score, players: court, compare, href: "/ai-demo/match" })),
  pricePerPlayer: null,
  pricePerSession: null,
};

const statRows: [string, string, number, number][] = [
  ["points", "Poin menang", 24, 21],
  ["smash", "Smash", 4, 7],
  ["volley", "Volley di net", 12, 15],
  ["bandeja", "Bandeja", 6, 3],
  ["lob", "Lob", 11, 7],
  ["wall", "Keluar back wall", 9, 5],
  ["rally", "Rally > 10 pukulan", 5, 5],
];

const momentRows: [string, string, string, "A" | "B", string, boolean][] = [
  ["03:12", "Smash winner", "Arya", "B", "smash", true],
  ["07:45", "Rally 18 pukulan", "Semua", "A", "rally", true],
  ["11:02", "Keluar back wall", "Rafi", "A", "wall", true],
  ["14:30", "Bandeja", "Dimas", "A", "bandeja", true],
  ["18:51", "Lob melewati net", "Rafi", "A", "lob", true],
  ["22:07", "Volley winner", "Bima", "B", "volley", true],
  ["26:40", "Smash winner", "Bima", "B", "smash", true],
  ["27:55", "Match point", "Tim A", "A", "points", true],
  ["09:48", "Keluar back wall", "Rafi", "A", "wall", false],
  ["16:20", "Smash keluar", "Dimas", "A", "smash", false],
];

export const demoAiMatch: AiMatchDetail = {
  id: "demo-M1",
  label: "Match 1",
  event: { title: "Mabar with Coach", date: "2026-11-26", href: "/ai-demo" },
  venue: "Padel Hubz, Court 2",
  timeRange: "20:12–20:41",
  teamA: ["Rafi", "Dimas"],
  teamB: ["Arya", "Bima"],
  sets: [
    { a: 6, b: 4 },
    { a: 3, b: 6 },
    { a: 7, b: 5 },
  ],
  videoUrl: null,
  stats: statRows.map(([key, label, a, b]) => ({ key, label, a, b })),
  moments: momentRows.map(([time, label, who, team, statKey, key]) => {
    const [m, sec] = time.split(":").map(Number);
    return { id: `${time}-${label}`, time, startSec: m * 60 + sec, label, who, team, statKey, key };
  }),
  me: {
    rating: 8.1,
    tag: "Jago back wall",
    sessionRank: 2,
    distanceM: 310,
    netPct: 38,
    winners: 7,
    note: "Pertahananmu solid dari belakang. Coba lebih cepat naik ke net bareng partner setelah lob yang dalam.",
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
