import { blankMatch, type OverlayMatch, type OverlayPlayer } from "@/lib/compData";

/**
 * `/overlay?sample=1` preview: transparent player cutouts (public/images/players/sample/) laid over
 * whoever is in the match, so the Match Day card can be checked before real photos exist. Nothing
 * is written to the players — it's display-only, for this one overlay URL.
 */
export const SAMPLE_PLAYER_PHOTOS = [
  "ajeng", "anisun", "antik", "aulia", "ayu", "cyntia", "farah",
  "fita", "grace", "isna", "lovely", "niken", "rina", "veemay",
].map((n) => `/images/players/sample/${n}.webp`);

export const hasPairs = (m: OverlayMatch | null | undefined) => !!(m?.team_a_name || m?.team_a_players?.length);

/** Every player of the match gets a sample cutout, in a stable order. */
export function withSamplePhotos(m: OverlayMatch): OverlayMatch {
  let i = 0;
  const put = (ps: OverlayPlayer[] | undefined) =>
    ps?.map((p) => ({ ...p, photoUrl: SAMPLE_PLAYER_PHOTOS[i++ % SAMPLE_PLAYER_PHOTOS.length], cutout: true }));
  return { ...m, team_a_players: put(m.team_a_players), team_b_players: put(m.team_b_players) };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- same loose client shape as compData's offAirFallback
type AnySupa = { from: (table: string) => any };

/**
 * A stand-in match of the event's first two teams (group stage), for an event that has no match
 * rows yet (draft, bracket not generated). `base` carries the event's own name/venue/date.
 */
export async function buildSampleMatch(supabase: AnySupa, eventId: string, base: OverlayMatch | null): Promise<OverlayMatch | null> {
  const { data: teams } = await supabase.from("comp_teams").select("*").eq("event_id", eventId).order("created_at").limit(2);
  if (!teams || teams.length < 2) return base;
  const { data: links } = await supabase.from("comp_team_players").select("*").eq("event_id", eventId).order("slot");
  const ids: string[] = (links ?? []).map((l: { player_id: string }) => l.player_id);
  const { data: players } = ids.length ? await supabase.from("players").select("id, name").in("id", ids) : { data: [] };
  const nameOf = (id: string) => (players ?? []).find((p: { id: string }) => p.id === id)?.name ?? "?";
  const side = (teamId: string): OverlayPlayer[] =>
    (links ?? []).filter((l: { team_id: string }) => l.team_id === teamId).map((l: { player_id: string }) => ({ name: nameOf(l.player_id), photoUrl: null }));
  const [a, b] = teams;
  return {
    ...blankMatch({
      session_label: base?.session_label ?? "",
      venue: base?.venue ?? "",
      starts_at: base?.starts_at ?? null,
      ends_at: base?.ends_at ?? null,
    }),
    event_id: eventId,
    stage: "group",
    group_label: a.group_label ?? "A",
    team_a_name: a.name,
    team_b_name: b.name,
    team_a_players: side(a.id),
    team_b_players: side(b.id),
  };
}
