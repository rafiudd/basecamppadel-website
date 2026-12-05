import type { CompEvent } from "@/lib/database.types";
import { friendly, int, str, type Supa } from "./_shared";

/** Event helpers shared by the create, edit and duplicate actions and the event page (not actions themselves). */

export function slugify(s: string) {
  const base = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${base || "event"}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Event detail fields present in the form (an edit form may send only some of them). */
export function readDetails(fd: FormData) {
  const all = {
    title: () => str(fd, "title") || "Event",
    description: () => str(fd, "description"),
    event_date: () => str(fd, "event_date") || null,
    start_time: () => str(fd, "start_time") || null,
    venue_id: () => str(fd, "venue_id") || null,
    court_ids: () => fd.getAll("court_ids").map(String).filter(Boolean),
    price: () => str(fd, "price"),
    price_amount: () => Math.max(0, Number(str(fd, "price_amount")) || 0),
    duration_hours: () => Math.max(0.5, Number(str(fd, "duration_hours")) || 2),
    whatsapp_url: () => str(fd, "whatsapp_url") || null,
    match_minutes: () => Math.max(5, int(fd, "match_minutes", 20)),
    published: () => fd.getAll("published").includes("on"),
    overlay_theme: () => str(fd, "overlay_theme") || null,
  };
  // an unchecked checkbox sends nothing, so forms mark these two with an empty hidden input
  return Object.fromEntries(
    Object.entries(all)
      .filter(([k]) => fd.has(k) || k === "title")
      .map(([k, read]) => [k, read()]),
  ) as Partial<{ [K in keyof typeof all]: ReturnType<(typeof all)[K]> }> & { title: string };
}

export async function insertTeams(supabase: Supa, eventId: string, teams: { p1: string; p2: string; group?: string | null }[]) {
  if (!teams.length) return;
  const { data: players } = await supabase.from("players").select("id, name").in("id", teams.flatMap((t) => [t.p1, t.p2]));
  const name = (id: string) => players?.find((p) => p.id === id)?.name ?? "?";
  for (const t of teams) {
    const { data: team, error } = await supabase
      .from("comp_teams")
      .insert({ event_id: eventId, name: `${name(t.p1)} / ${name(t.p2)}`, group_label: t.group || null })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const { error: linkErr } = await supabase.from("comp_team_players").insert([
      { team_id: team.id, event_id: eventId, player_id: t.p1, slot: 1 },
      { team_id: team.id, event_id: eventId, player_id: t.p2, slot: 2 },
    ]);
    if (linkErr) {
      await supabase.from("comp_teams").delete().eq("id", team.id);
      throw new Error(friendly(linkErr.message));
    }
  }
}

/** Active players (mabar) or teams (kompetisi) of an event. */
export async function getParticipantCount(supabase: Supa, event: CompEvent): Promise<number> {
  if (event.type === "kompetisi") {
    const { count } = await supabase
      .from("comp_teams")
      .select("id", { count: "exact", head: true })
      .eq("event_id", event.id);
    return count ?? 0;
  }
  if (event.gen_event_id) {
    const { count } = await supabase
      .from("gen_participants")
      .select("id", { count: "exact", head: true })
      .eq("event_id", event.gen_event_id)
      .eq("active", true);
    return count ?? 0;
  }
  return 0;
}
