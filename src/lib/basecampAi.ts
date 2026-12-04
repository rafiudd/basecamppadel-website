/**
 * Basecamp AI — the data the UI expects from the recording/analysis backend. Nothing produces this
 * yet (see docs/data-gaps-ui.md §3): the loaders return null and every AI section shows its empty
 * state. When the backend lands, fill these loaders in; the components don't change.
 */

/** One recorded match in the player's form strip ("Form"), oldest first. */
export type AiFormEntry = {
  matchId: string;
  /** ISO date the match was played. */
  date: string;
  /** AI rating, 0–10, one decimal. */
  rating: number;
  /** /match/[id] once that page exists; without it the chip isn't a link. */
  href?: string;
};

/** Shot counts over the player's last matches ("Gaya pukulan"). */
export type AiShotCount = { label: string; count: number };

/** Heat spot on a vertical court: x/y in % (0,0 = top-left of the far side; the player is the bottom half). */
export type AiHeatSpot = { x: number; y: number; /** 0–1 */ weight: number };

export type AiCourtArea = {
  spots: AiHeatSpot[];
  /** Plain-language takeaways under the heatmap, each with a highlighted figure: { value: "62%", text: "waktu di area belakang kanan" }. */
  insights: { value: string; text: string }[];
};

export type AiClip = {
  id: string;
  title: string;
  /** ISO date. */
  date: string;
  /** "Match 1", "Grup A" … */
  matchLabel: string;
  thumbnailUrl?: string | null;
  href?: string;
};

export type AiPlayerStats = {
  /** How many of the player's matches were recorded and analysed. */
  matchCount: number;
  form: AiFormEntry[];
  /** How many matches the shot counts cover (the design says "5 match terakhir"). */
  shotsOverMatches: number;
  shots: AiShotCount[];
  area: AiCourtArea | null;
  clips: AiClip[];
  totalClips: number;
  /** "Lihat semua klip" target; hidden without it. */
  clipsHref?: string;
};

/** A player's AI statistics, or null while there's no recording backend / nothing recorded. */
export async function getAiPlayerStats(playerId: string | null | undefined): Promise<AiPlayerStats | null> {
  void playerId;
  return null;
}

// ---------------------------------------------------------------- event recordings ("Rekaman & Analisis")

/** A tagged moment in a recorded match ("04:21 · Smash winner"). Locked until the player pays. */
export type AiMoment = { time: string; label: string };

/** One player as the AI found them on court, for "Temukan dirimu". */
export type AiSessionPlayer = {
  id: string;
  /** Display name, or a neutral label ("Pemain 1") until the player claims themselves. */
  name: string;
  team: "A" | "B";
  /** "kanan" / "kiri" side of their half. */
  position: "kanan" | "kiri";
  /** Where they stood at the start, in % of the horizontal court (0,0 = top-left). */
  x: number;
  y: number;
  rating: number;
  /** Play-style tag ("Jago back wall"). */
  tag?: string | null;
  shots: number;
  winners: number;
  /** Metres run in the match. */
  distanceM: number;
  /** A preview of their moments; the rest are counted in totalClips. */
  moments: AiMoment[];
  totalClips: number;
};

/** A side-by-side team figure on the score card ("Smash 4 – 7"). */
export type AiTeamCompare = { label: string; a: number; b: number };

export type AiSessionMatch = {
  id: string;
  /** "M1", "M2" … */
  label: string;
  /** "6–4". */
  score: string;
  players: AiSessionPlayer[];
  compare: AiTeamCompare[];
  /** /match/[id] once that page exists. */
  href?: string;
};

export type AiEventSession = {
  matches: AiSessionMatch[];
  /** Rp to unlock one player's recording / the whole session; null until pricing is set (data-gaps §2). */
  pricePerPlayer: number | null;
  pricePerSession: number | null;
};

/** An event's recordings, or null when the event wasn't recorded / there's no backend yet. */
export async function getAiEventSession(eventId: string): Promise<AiEventSession | null> {
  void eventId;
  return null;
}

// ---------------------------------------------------------------- one match (/match/[id])

/** A tappable team figure: the moments with the same `statKey` are its clips. */
export type AiMatchStat = { key: string; label: string; a: number; b: number };

export type AiMatchMoment = {
  id: string;
  /** "03:12" into the match. */
  time: string;
  /** Seconds into the video, to seek the player. */
  startSec: number;
  label: string;
  /** Player name, "Tim A", or "Semua". */
  who: string;
  team: "A" | "B";
  statKey: string;
  /** Shown before a stat filter is picked ("Momen penting"). */
  key: boolean;
};

/** The signed-in player's own read-out ("Rating kamu"). */
export type AiMatchMe = {
  rating: number;
  tag?: string | null;
  /** 2 = second-best rating in the session. */
  sessionRank?: number | null;
  distanceM: number;
  netPct: number;
  winners: number;
  /** AI draft or the coach's final note. */
  note: string;
  noteByCoach: boolean;
};

export type AiMatchDetail = {
  id: string;
  /** "Match 1". */
  label: string;
  event: { title: string; date: string; href: string };
  venue: string;
  /** "20:12–20:41". */
  timeRange: string;
  teamA: string[];
  teamB: string[];
  /** Games per set; the winning set is highlighted. */
  sets: { a: number; b: number }[];
  videoUrl: string | null;
  /** Optional synchronized 2D tactical court radar video for the "Peta 2D" toggle. */
  video2dUrl?: string | null;
  stats: AiMatchStat[];
  moments: AiMatchMoment[];
  /** Null for visitors and players who haven't claimed themselves in this match. */
  me: AiMatchMe | null;
  /** Highlight reel; the download button is hidden without it. */
  highlightUrl?: string | null;
};

/** A recorded match, or null (no backend yet / unknown id → 404). */
export async function getAiMatch(matchId: string): Promise<AiMatchDetail | null> {
  void matchId;
  return null;
}

// ---------------------------------------------------------------- hub (/ai)

export type AiHubSession = {
  id: string;
  /** ISO date. */
  date: string;
  kind: "mabar" | "kompetisi" | "liga" | "kelas";
  title: string;
  venue: string;
  /** "Court 2 · 16 pemain". */
  meta: string;
  /** Per-match scores ("6–4"), or a summary ("12 match"). */
  scores: string[];
  /** Analysis finished; otherwise "Sedang diproses". */
  ready: boolean;
  /** The event's Rekaman tab. */
  href: string;
};

export type AiLiveCourt = { id: string; court: string; venue: string; scoreLine: string; href?: string };

export type AiHubClip = { id: string; title: string; meta: string; thumbnailUrl?: string | null; href?: string };

/** One of the signed-in player's claimed matches ("Match saya"). */
export type AiMyMatch = { id: string; rating: number; vs: string; date: string; href?: string };

export type AiHub = {
  live: AiLiveCourt[];
  sessions: AiHubSession[];
  clips: AiHubClip[];
};

/** Recent recorded sessions, live courts and highlights, or null when there's nothing yet. */
export async function getAiHub(): Promise<AiHub | null> {
  return null;
}

/** The signed-in player's claimed matches, newest first; [] without any. */
export async function getAiMyMatches(playerId: string | null | undefined): Promise<AiMyMatch[]> {
  void playerId;
  return [];
}

/** Rating chip colour from the design: ≥ 8 yellow, ≥ 7 neutral, below that soft coral. */
export function ratingChipClass(rating: number): string {
  return rating >= 8 ? "bg-volt" : rating >= 7 ? "bg-[#ECE6DC]" : "bg-[#FFB4A5]";
}
