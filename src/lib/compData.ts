import type { createClient } from "@/lib/supabase/server";
import { courtLabel } from "@/lib/format";
import {
  computeStandings,
  findConflicts,
  KO_ORDER,
  type Conflict,
  type KoStage,
  type ResultMatch,
  type StandingRow,
} from "@/lib/competition";
import type { CompEvent, CompTeam, Court, Match, Player, Venue } from "@/lib/database.types";

type Supa = Awaited<ReturnType<typeof createClient>>;

export type TeamWithPlayers = CompTeam & { players: Pick<Player, "id" | "name">[] };

export type GroupView = {
  label: string;
  teams: TeamWithPlayers[];
  standings: StandingRow[];
  matches: Match[];
  complete: boolean;
};

export type CompetitionData = {
  event: CompEvent;
  venue: Venue | null;
  courts: Court[];
  teams: TeamWithPlayers[];
  matches: Match[];
  groups: GroupView[];
  ko: { stage: KoStage; matches: Match[] }[];
  groupStageComplete: boolean;
  koStarted: boolean;
  conflicts: Conflict[];
  league: { id: string; name: string; slug: string } | null;
};

// plain helpers instead of closures on CompetitionData, so the data can be passed to client components
export const teamNameOf = (teams: { id: string; name: string }[], id: string | null) => teams.find((t) => t.id === id)?.name ?? "—";
/** The YouTube link set for this court (edit-event modal), for a match row being created on it. */
export const streamUrlFor = (event: Pick<CompEvent, "court_stream_urls">, courtId: string | null): string | null =>
  (courtId && event.court_stream_urls?.[courtId]) || null;

export const courtNameOf = (courts: { id: string; name: string }[], id: string | null) => {
  const c = courts.find((x) => x.id === id);
  return c ? courtLabel(c.name) : "—";
};

export const toResult = (m: Match): ResultMatch => ({
  a: m.team_a_id ?? "",
  b: m.team_b_id ?? "",
  ga: m.team_a_games,
  gb: m.team_b_games,
  winner: m.winner_team_id,
  wo: m.is_wo,
  finished: m.status === "finished",
});

/** "2026-10-30" + "18:00" (WIB wall time) -> UTC ISO. */
export function wibToIso(date: string, time: string): string {
  const [y, mo, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(Date.UTC(y, mo - 1, d, hh - 7, mm || 0)).toISOString();
}

/** "18:00" + 2 -> "20:00" (wraps past midnight). */
export const addHours = (time: string, hours: number) => {
  const [h, m] = time.split(":").map(Number);
  return `${String((h + hours) % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

/**
 * A minimal fake `Match` row carrying just a name/venue/date (an event's own, when there's no real
 * match row to show) — the off-air overlay card only ever reads session_label/venue/starts_at/
 * ends_at off it, so the rest of the shape is inert filler. Shared by the overlay page's server-side
 * fallback and useLiveMatch's client-side one, so both agree on what an "off-air" row looks like.
 */
export function blankMatch(overrides: Pick<Match, "session_label" | "venue" | "starts_at" | "ends_at">): Match {
  return {
    id: "", session_id: null, set_label: "", team_a_name: "", team_b_name: "",
    team_a_player_ids: [], team_b_player_ids: [], team_a_sets: [0, 0], team_b_sets: [0, 0],
    team_a_game: "0", team_b_game: "0", serve: "A", is_live: false, stream_url: null, court_id: null,
    timer_running: false, timer_start: null, timer_base_seconds: 0, status: "scheduled", winner: null,
    event_id: null, stage: null, group_label: null, round_no: null, bracket_pos: null,
    team_a_id: null, team_b_id: null, team_a_games: 0, team_b_games: 0, winner_team_id: null,
    is_wo: false, is_bye: false, next_match_id: null, next_slot: null, gen_match_id: null,
    created_at: "", updated_at: "",
    ...overrides,
  };
}

/** Minimal client shape this needs — works with both the server (`supabase/server`) and browser clients. */
type AnySupa = { from: (table: string) => any };

/**
 * Nothing's ON AIR for this event(/court): the next scheduled match, else a `blankMatch` of the
 * event's own name/venue/date. Used both on first render (overlay page, server-side) and whenever
 * the client-side realtime hook needs to re-derive the same "waiting" state after a match ends.
 */
export async function offAirFallback(supabase: AnySupa, eventId: string, courtId?: string): Promise<Match | null> {
  const { data: scheduled } = await supabase
    .from("matches")
    .select("*")
    .eq("event_id", eventId)
    .match(courtId ? { court_id: courtId } : {})
    .eq("status", "scheduled")
    .order("starts_at", { nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (scheduled) return scheduled;

  const { data: ev } = await supabase.from("events").select("title, venue_id, event_date, start_time").eq("id", eventId).maybeSingle();
  if (!ev) return null;
  const venueName = ev.venue_id ? ((await supabase.from("venues").select("name").eq("id", ev.venue_id).maybeSingle()).data?.name ?? "") : "";
  const startTime: string | undefined = ev.start_time?.slice(0, 5);
  return blankMatch({
    session_label: ev.title,
    venue: venueName,
    starts_at: ev.event_date && startTime ? wibToIso(ev.event_date, startTime) : null,
    ends_at: ev.event_date && startTime ? wibToIso(ev.event_date, addHours(startTime, 2)) : null,
  });
}

/** `cutout`: a transparent full-body photo (drawn standing beside the VS panel) rather than a portrait. */
export type OverlayPlayer = { name: string; photoUrl: string | null; cutout?: boolean };
export type OverlayMatch = Match & { team_a_players?: OverlayPlayer[]; team_b_players?: OverlayPlayer[] };

/**
 * Who's about to play, for the overlay's "Starting Soon" card: each side's player name + photo (when
 * they have one), resolved from the scheduled match's own team_a/b_player_ids. Only worth the extra
 * query while off air — a live match's lower third already names the teams.
 */
export async function attachMatchPlayers(supabase: AnySupa, match: Match): Promise<OverlayMatch> {
  const ids = [...(match.team_a_player_ids ?? []), ...(match.team_b_player_ids ?? [])];
  if (!ids.length) return match;
  const { data: players } = await supabase.from("players").select("id, name, photo_url").in("id", ids);
  const byId = new Map<string, Pick<Player, "id" | "name" | "photo_url">>(
    (players ?? []).map((p: Pick<Player, "id" | "name" | "photo_url">) => [p.id, p]),
  );
  const resolve = (pids: string[] | null | undefined): OverlayPlayer[] =>
    (pids ?? []).map((id) => ({ name: byId.get(id)?.name ?? "?", photoUrl: byId.get(id)?.photo_url ?? null }));
  return { ...match, team_a_players: resolve(match.team_a_player_ids), team_b_players: resolve(match.team_b_player_ids) };
}

/** UTC ISO -> "HH:MM" WIB, for <input type="time">. */
export function isoToWibTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export async function loadCompetition(supabase: Supa, by: { id?: string; slug?: string }): Promise<CompetitionData | null> {
  let q = supabase.from("events").select("*");
  q = by.id ? q.eq("id", by.id) : q.eq("slug", by.slug ?? "");
  const { data: event } = await q.maybeSingle();
  if (!event) return null;

  const [{ data: teams }, { data: links }, { data: matches }, { data: courts }, { data: venue }, { data: league }] = await Promise.all([
    supabase.from("comp_teams").select("*").eq("event_id", event.id).order("created_at"),
    supabase.from("comp_team_players").select("*").eq("event_id", event.id).order("slot"),
    supabase.from("matches").select("*").eq("event_id", event.id).order("starts_at", { nullsFirst: false }).order("bracket_pos").order("created_at"),
    supabase.from("courts").select("*").order("name"),
    event.venue_id
      ? supabase.from("venues").select("*").eq("id", event.venue_id).maybeSingle()
      : Promise.resolve({ data: null }),
    event.league_id
      ? supabase.from("leagues").select("id, name, slug").eq("id", event.league_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const playerIds = [...new Set((links ?? []).map((l) => l.player_id))];
  const { data: players } = playerIds.length
    ? await supabase.from("players").select("id, name").in("id", playerIds)
    : { data: [] as Pick<Player, "id" | "name">[] };

  const teamList: TeamWithPlayers[] = (teams ?? []).map((t) => ({
    ...t,
    players: (links ?? [])
      .filter((l) => l.team_id === t.id)
      .map((l) => (players ?? []).find((p) => p.id === l.player_id))
      .filter((p): p is Pick<Player, "id" | "name"> => !!p),
  }));
  const matchList = matches ?? [];
  const courtList = courts ?? [];

  const labels = [...new Set(teamList.map((t) => t.group_label).filter((l): l is string => !!l))].sort();
  const groups: GroupView[] = labels.map((label) => {
    const gTeams = teamList.filter((t) => t.group_label === label);
    const gMatches = matchList.filter((m) => m.stage === "group" && m.group_label === label);
    return {
      label,
      teams: gTeams,
      matches: gMatches,
      standings: computeStandings(gTeams.map((t) => t.id), gMatches.map(toResult), event.draw_seed),
      complete: gMatches.length > 0 && gMatches.every((m) => m.status === "finished"),
    };
  });

  const koMatches = matchList.filter((m) => m.stage && m.stage !== "group");
  const ko = KO_ORDER.map((stage) => ({
    stage,
    matches: koMatches.filter((m) => m.stage === stage).sort((a, b) => (a.bracket_pos ?? 0) - (b.bracket_pos ?? 0)),
  })).filter((r) => r.matches.length > 0);

  const timed = matchList
    .filter((m) => !m.is_bye && m.status !== "finished")
    .map((m) => ({
      id: m.id,
      court_id: m.court_id,
      starts_at: m.starts_at,
      teams: [m.team_a_id, m.team_b_id].filter((t): t is string => !!t),
    }));

  return {
    event,
    venue: venue ?? null,
    courts: courtList,
    teams: teamList,
    matches: matchList,
    groups,
    ko,
    groupStageComplete: groups.length > 0 && groups.every((g) => g.complete),
    koStarted: koMatches.some((m) => !m.is_bye && (m.status !== "scheduled" || m.team_a_games + m.team_b_games > 0)),
    conflicts: findConflicts(timed, event.match_minutes),
    league: league ?? null,
  };
}

export function matchLabel(m: Match): string {
  if (m.stage === "group") return `Grup ${m.group_label ?? ""}`;
  const names: Record<string, string> = { r16: "16 besar", qf: "8 besar", sf: "Semifinal", final: "Final" };
  const short: Record<string, string> = { r16: "R16", qf: "QF", sf: "SF", final: "" };
  const s = m.stage ?? "";
  return s === "final" ? "Final" : `${names[s] ?? ""} · ${short[s] ?? ""}${m.bracket_pos ?? ""}`;
}
