import type {
  AiEventSession,
  AiHub,
  AiHubClip,
  AiHubSession,
  AiMatchDetail,
  AiMatchMe,
  AiMatchMoment,
  AiMatchStat,
  AiMyMatch,
  AiPlayerStats,
  AiSessionMatch,
  AiSessionPlayer,
  AiTeamCompare,
} from "@/lib/basecampAi";
import { getDb } from "@/lib/mongodb";

type AiSessionDoc = {
  id: string;
  event_id: string;
  event_slug: string;
  date: string;
  kind: "mabar" | "kompetisi" | "liga" | "kelas";
  title: string;
  venue: string;
  meta: string;
  scores: string[];
  ready: boolean;
  price_per_player: number | null;
  price_per_session: number | null;
  clips?: AiHubClip[];
};

type AiMatchDoc = {
  id: string;
  session_id: string;
  event_id: string;
  event_slug?: string;
  label: string;
  display_label?: string;
  score: string;
  event: { title: string; date: string; href: string };
  venue: string;
  time_range: string;
  team_a: string[];
  team_b: string[];
  sets: { a: number; b: number }[];
  video_url: string | null;
  video_2d_url?: string | null;
  highlight_url?: string | null;
  players: AiSessionPlayer[];
  compare: AiTeamCompare[];
  stats: AiMatchStat[];
  summary_totals?: AiMatchDetail["summaryTotals"];
  team_heatmaps?: AiMatchDetail["teamHeatmaps"];
  moments: AiMatchMoment[];
  featured_me?: AiMatchMe | null;
};

type AiPlayerStatsDoc = {
  id: string;
  player_id: string;
  is_poc_featured?: boolean;
  match_count: number;
  form: AiPlayerStats["form"];
  shots_over_matches: number;
  shots: AiPlayerStats["shots"];
  point_efficiency?: AiPlayerStats["pointEfficiency"];
  area: AiPlayerStats["area"];
  clips: AiPlayerStats["clips"];
  total_clips: number;
  clips_href?: string;
  my_matches?: AiMyMatch[];
};

async function safeDb(target?: "dev" | "prod") {
  try {
    return await getDb(target);
  } catch {
    return null;
  }
}

/** Reads recent recorded sessions and highlight clips from `ai_sessions`. Returns null when empty. */
export async function loadAiHub(target?: "dev" | "prod"): Promise<AiHub | null> {
  const db = await safeDb(target);
  if (!db) return null;

  const docs = await db
    .collection<AiSessionDoc>("ai_sessions")
    .find({})
    .sort({ date: -1 })
    .limit(30)
    .toArray();

  if (docs.length === 0) return null;

  const sessions: AiHubSession[] = docs.map((d) => ({
    id: d.id,
    date: d.date,
    kind: d.kind,
    title: d.title,
    venue: d.venue,
    meta: d.meta,
    scores: d.scores ?? [],
    ready: Boolean(d.ready),
    href: `/jadwal/${d.event_slug}?tab=rekaman`,
  }));

  const clips: AiHubClip[] = docs.flatMap((d) => d.clips ?? []).slice(0, 12);

  return { live: [], sessions, clips };
}

/** Reads an event's recorded matches from `ai_sessions` + `ai_matches` by event ID or slug. */
export async function loadAiEventSession(
  eventIdOrSlug: string,
  target?: "dev" | "prod",
): Promise<AiEventSession | null> {
  const db = await safeDb(target);
  if (!db) return null;

  const session = await db
    .collection<AiSessionDoc>("ai_sessions")
    .findOne({ $or: [{ event_id: eventIdOrSlug }, { event_slug: eventIdOrSlug }, { id: eventIdOrSlug }] });
  if (!session) return null;

  const matchDocs = await db
    .collection<AiMatchDoc>("ai_matches")
    .find({ session_id: session.id })
    .sort({ id: 1 })
    .toArray();

  if (matchDocs.length === 0) return null;

  const matches: AiSessionMatch[] = matchDocs.map((m) => ({
    id: m.id,
    label: m.label,
    score: m.score,
    players: m.players ?? [],
    compare: m.compare ?? [],
    href: `/match/${m.id}`,
  }));

  return {
    matches,
    pricePerPlayer: session.price_per_player ?? null,
    pricePerSession: session.price_per_session ?? null,
  };
}

/** Reads a single match detail from `ai_matches`. */
export async function loadAiMatch(
  matchId: string,
  options?: { target?: "dev" | "prod"; includeFeaturedMe?: boolean },
): Promise<AiMatchDetail | null> {
  const db = await safeDb(options?.target);
  if (!db) return null;

  const doc = await db.collection<AiMatchDoc>("ai_matches").findOne({ id: matchId });
  if (!doc) return null;

  return {
    id: doc.id,
    label: doc.display_label ?? doc.label,
    event: doc.event,
    venue: doc.venue,
    timeRange: doc.time_range,
    teamA: doc.team_a ?? [],
    teamB: doc.team_b ?? [],
    sets: doc.sets ?? [],
    videoUrl: doc.video_url ?? null,
    video2dUrl: doc.video_2d_url ?? null,
    stats: doc.stats ?? [],
    summaryTotals: doc.summary_totals ?? null,
    teamHeatmaps: doc.team_heatmaps ?? null,
    moments: doc.moments ?? [],
    me: options?.includeFeaturedMe ? (doc.featured_me ?? null) : null,
    highlightUrl: doc.highlight_url ?? null,
  };
}

/** Reads a player's aggregated AI statistics from `ai_player_stats`. */
export async function loadAiPlayerStats(
  playerId: string | null | undefined,
  options?: { target?: "dev" | "prod"; fallbackFeatured?: boolean },
): Promise<AiPlayerStats | null> {
  const db = await safeDb(options?.target);
  if (!db) return null;

  let doc: AiPlayerStatsDoc | null = null;
  if (playerId) {
    doc = await db.collection<AiPlayerStatsDoc>("ai_player_stats").findOne({ player_id: playerId });
  }
  if (!doc && options?.fallbackFeatured) {
    doc = await db.collection<AiPlayerStatsDoc>("ai_player_stats").findOne({ is_poc_featured: true });
  }
  if (!doc) return null;

  return {
    matchCount: doc.match_count,
    form: doc.form ?? [],
    shotsOverMatches: doc.shots_over_matches,
    shots: doc.shots ?? [],
    pointEfficiency: doc.point_efficiency,
    area: doc.area ?? null,
    clips: doc.clips ?? [],
    totalClips: doc.total_clips ?? 0,
    clipsHref: doc.clips_href,
  };
}

/** Reads a signed-in player's claimed matches from `ai_player_stats`. */
export async function loadAiMyMatches(
  playerId: string | null | undefined,
  options?: { target?: "dev" | "prod"; fallbackFeatured?: boolean },
): Promise<AiMyMatch[]> {
  const db = await safeDb(options?.target);
  if (!db) return [];

  let doc: AiPlayerStatsDoc | null = null;
  if (playerId) {
    doc = await db.collection<AiPlayerStatsDoc>("ai_player_stats").findOne({ player_id: playerId });
  }
  if (!doc && options?.fallbackFeatured) {
    doc = await db.collection<AiPlayerStatsDoc>("ai_player_stats").findOne({ is_poc_featured: true });
  }
  return doc?.my_matches ?? [];
}
