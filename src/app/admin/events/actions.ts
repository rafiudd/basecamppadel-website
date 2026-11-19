"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { groupLabel, planFormat, splitIntoGroups } from "@/lib/competition";
import type { CompEvent, GenFormat, ScoreMode } from "@/lib/database.types";
import type { ActionState } from "@/lib/actionState";
import { isAmericanoFormat, isFixedFormat, presetPoints } from "@/lib/events";
import { assertEditableRoster, friendly, guard, guardResult, int, load, revalidateEvent, str, type Supa } from "./_shared";
import { readPostedPrep } from "./_prep";
import { resetMabarEvent } from "./mabar-actions";
import { resetCompetition } from "./match-actions";
import { sendPushToAll } from "@/lib/webpush";

/** Event lifecycle: create (wizard), edit, delete, and the team roster before the schedule exists. */

function slugify(s: string) {
  const base = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${base || "event"}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Event detail fields present in the form (an edit form may send only some of them). */
function readDetails(fd: FormData) {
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
  };
  // an unchecked checkbox sends nothing, so forms mark these two with an empty hidden input
  return Object.fromEntries(
    Object.entries(all)
      .filter(([k]) => fd.has(k) || k === "title")
      .map(([k, read]) => [k, read()]),
  ) as Partial<{ [K in keyof typeof all]: ReturnType<(typeof all)[K]> }> & { title: string };
}

/** The wizard's Persiapan step, read before anything is written so a bad value fails the whole create. */
async function readWizardPrep(supabase: Supa, fd: FormData) {
  return fd.has("prep") ? { prep: await readPostedPrep(supabase, fd, null) } : {};
}

/** Points come from the chosen preset (copied onto the event so later preset edits don't change it). */
async function readPreset(supabase: Supa, fd: FormData) {
  const presetId = str(fd, "point_preset_id");
  const { data } = presetId
    ? await supabase.from("point_presets").select("id, rules").eq("id", presetId).maybeSingle()
    : { data: null };
  return { point_preset_id: data?.id ?? null, ...presetPoints(data?.rules ?? null) };
}

// ---------------------------------------------------------------- create / edit / delete

/** Wizard submit. Kompetisi: `teams` JSON [{ p1, p2, group }]. Mabar: `player_ids` (free formats) or `teams` (fixed partner). */
export async function createCompetition(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const { id, volume } =
      str(fd, "event_type") === "mabar" ? { id: await createMabar(supabase, fd), volume: null } : await createKompetisi(supabase, fd);
    revalidateEvent(id);

    // Fire-and-forget: push notification to all subscribers about new event
    const eventTitle = str(fd, "title") || "Event Baru";
    const eventType = str(fd, "event_type") === "mabar" ? "Mabar" : "Kompetisi";
    sendPushToAll({
      title: `🏸 ${eventType} Baru — Basecamp Padel`,
      body: eventTitle,
      url: `/jadwal`,
    }).catch(() => {}); // non-blocking, ignore errors

    // A league volume goes back to its league so the admin can carry on with the next volume.
    redirect(volume ? `/admin/liga/${volume.league_id}?created=${volume.volume_number}` : `/admin/events/${id}`);
  });
}

async function createKompetisi(supabase: Supa, fd: FormData) {
  const numTeams = int(fd, "num_teams", 6);
  const numGroups = int(fd, "num_groups", 2);
  const advance = int(fd, "advance_per_group", 2);
  const plan = planFormat({ teams: numTeams, groups: numGroups, advance });
  if (plan.errors.length) throw new Error(plan.errors.join(" "));

  const filled = readPairs(fd);
  if (filled.length > numTeams) throw new Error(`Jumlah tim (${filled.length}) melebihi format (${numTeams}).`);

  const details = readDetails(fd);
  const prep = await readWizardPrep(supabase, fd);
  const volume = await readLeagueVolume(supabase, fd);

  const { data: event, error } = await supabase
    .from("events")
    .insert({
      ...details,
      ...prep,
      ...(await readPreset(supabase, fd)),
      slug: slugify(details.title),
      type: "kompetisi",
      num_teams: numTeams,
      num_groups: numGroups,
      advance_per_group: advance,
      ko_start: plan.koStart ?? "final",
      league_id: volume?.league_id ?? null,
      league_volume_id: volume?.id ?? null,
      volume_number: volume?.volume_number ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  if (volume) await claimLeagueVolume(supabase, volume, event.id);

  await insertTeams(supabase, event.id, filled);
  return { id: event.id as string, volume };
}

/** The league volume slot this event fills, read from the DB so the form can't point at another league's slot. */
async function readLeagueVolume(supabase: Supa, fd: FormData) {
  const volumeId = str(fd, "league_volume_id");
  if (!volumeId) return null;
  const { data: volume } = await supabase
    .from("league_volumes")
    .select("id, league_id, volume_number, event_id")
    .eq("id", volumeId)
    .maybeSingle();
  if (!volume) throw new Error("Volume liga tidak ditemukan.");
  const leagueId = str(fd, "league_id");
  if (leagueId && volume.league_id !== leagueId) throw new Error("Volume ini bukan milik liga tersebut.");
  if (volume.event_id) throw new Error(`Vol. ${volume.volume_number} sudah punya event.`);
  return volume;
}

/** Links the event to its slot only if the slot is still empty; a double submit loses and its event is removed. */
async function claimLeagueVolume(
  supabase: Supa,
  volume: { id: string; volume_number: number },
  eventId: string,
) {
  const { error } = await supabase
    .from("league_volumes")
    .update({ event_id: eventId })
    .eq("id", volume.id)
    .is("event_id", null);
  const { data: claimed } = await supabase.from("league_volumes").select("event_id").eq("id", volume.id).maybeSingle();
  if (error || claimed?.event_id !== eventId) {
    await supabase.from("events").delete().eq("id", eventId);
    throw new Error(error?.message ?? `Vol. ${volume.volume_number} sudah punya event.`);
  }
}

function readPairs(fd: FormData) {
  const teams = JSON.parse(str(fd, "teams") || "[]") as { p1: string; p2: string; group?: string | null }[];
  const filled = teams.filter((t) => t.p1 && t.p2);
  const ids = filled.flatMap((t) => [t.p1, t.p2]);
  if (new Set(ids).size !== ids.length) throw new Error("Satu pemain tidak boleh ada di dua tim.");
  return filled;
}

const MABAR_FORMATS: GenFormat[] = ["americano", "mexicano", "fixed_americano", "fixed_mexicano"];
const SCORE_MODES: ScoreMode[] = ["best_of", "race_to", "points"];

/** Mabar rounds run on the generator tables; the event links to its gen_event. Rounds are made on the event page after check-in. */
async function createMabar(supabase: Supa, fd: FormData) {
  const format = str(fd, "mabar_format") as GenFormat;
  if (!MABAR_FORMATS.includes(format)) throw new Error("Pilih format mabar.");
  const fixed = isFixedFormat(format);
  const pairs = fixed ? readPairs(fd) : [];
  const playerIds = fixed ? pairs.flatMap((t) => [t.p1, t.p2]) : [...new Set(fd.getAll("player_ids").map(String).filter(Boolean))];
  if (fixed && pairs.length < 2) throw new Error("Minimal 2 pasangan untuk format fixed partner.");
  if (!fixed && playerIds.length < 4) throw new Error("Minimal 4 pemain untuk mabar.");
  const quota = int(fd, "quota", 0);
  if (quota && quota < 4) throw new Error("Kuota minimal 4 pemain.");
  if (quota && playerIds.length > quota) throw new Error(`Peserta (${playerIds.length}) melebihi kuota (${quota}).`);

  const details = readDetails(fd);
  const prep = await readWizardPrep(supabase, fd);
  const { data: gen, error: genErr } = await supabase
    .from("gen_events")
    .insert({ title: details.title, format, court_ids: details.court_ids ?? [] })
    .select("id")
    .single();
  if (genErr) throw new Error(genErr.message);

  const { data: players } = await supabase.from("players").select("id, name").in("id", playerIds);
  const name = (id: string) => players?.find((p) => p.id === id)?.name ?? "?";
  const rows = fixed
    ? pairs.flatMap((t, i) => [t.p1, t.p2].map((pid) => ({ event_id: gen.id, player_id: pid, display_name: name(pid), team_no: i + 1 })))
    : playerIds.map((pid) => ({ event_id: gen.id, player_id: pid, display_name: name(pid) }));
  const { error: partErr } = await supabase.from("gen_participants").insert(rows);
  if (partErr) {
    await supabase.from("gen_events").delete().eq("id", gen.id);
    throw new Error(partErr.message);
  }

  const { data: event, error } = await supabase
    .from("events")
    .insert({
      ...details,
      ...prep,
      ...(await readPreset(supabase, fd)),
      slug: slugify(details.title),
      type: "mabar",
      mabar_format: format,
      // Americano/fixed-americano: a real round count only makes sense once people check in — the
      // schedule generator (planWholeSchedule) computes and overwrites this for real. Mexicano/fixed
      // mexicano has no natural "complete" round count (pairing is standings-based), so there the
      // admin's number is the actual cap used.
      rounds: isAmericanoFormat(format) ? 1 : Math.max(1, int(fd, "rounds", 7)),
      gen_event_id: gen.id,
      quota: quota || null,
      score_mode: SCORE_MODES.includes(str(fd, "score_mode") as ScoreMode) ? (str(fd, "score_mode") as ScoreMode) : "points",
      points_target: Math.max(1, int(fd, "points_target", 24)),
    })
    .select("id")
    .single();
  if (error) {
    await supabase.from("gen_events").delete().eq("id", gen.id);
    throw new Error(error.message);
  }
  return event.id;
}

async function insertTeams(supabase: Supa, eventId: string, teams: { p1: string; p2: string; group?: string | null }[]) {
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

/** `stream_url:<courtId>` inputs (edit-event modal only) -> { [courtId]: url }, empty ones included. */
function readCourtStreamUrls(fd: FormData) {
  const map = new Map<string, string>();
  for (const key of fd.keys()) {
    if (key.startsWith("stream_url:")) map.set(key.slice("stream_url:".length), str(fd, key));
  }
  return map;
}

export async function updateCompetition(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const id = str(fd, "event_id");
    const data = await load(supabase, id);
    const patch: Partial<CompEvent> = readDetails(fd) as Partial<CompEvent>;
    if (data.event.status === "draft" && !data.matches.length) {
      const numTeams = int(fd, "num_teams", data.event.num_teams);
      const numGroups = int(fd, "num_groups", data.event.num_groups);
      const advance = int(fd, "advance_per_group", data.event.advance_per_group);
      const plan = planFormat({ teams: numTeams, groups: numGroups, advance });
      if (plan.errors.length) throw new Error(plan.errors.join(" "));
      Object.assign(patch, { num_teams: numTeams, num_groups: numGroups, advance_per_group: advance, ko_start: plan.koStart ?? "final" });
    }
    const courtStreamUrls = readCourtStreamUrls(fd);
    if (courtStreamUrls.size) {
      patch.court_stream_urls = Object.fromEntries([...courtStreamUrls].filter(([, url]) => url));
    }
    const { error } = await supabase.from("events").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    // Already-generated matches on these courts (past rounds, existing bracket) pick up the new
    // link too, not just future ones — a link change should apply retroactively, same event.
    for (const [courtId, url] of courtStreamUrls) {
      await supabase.from("matches").update({ stream_url: url || null }).eq("event_id", id).eq("court_id", courtId);
    }
    revalidateEvent(id);
  });
}

export async function deleteCompetition(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const id = str(fd, "event_id");
    const { data: ms } = await supabase.from("matches").select("id").eq("event_id", id);
    const matchIds = (ms ?? []).map((m) => m.id);
    // history rows would otherwise survive as orphans (match_id set null) and keep counting in W-L
    if (matchIds.length) await supabase.from("match_history").delete().in("match_id", matchIds);
    const { data: ev } = await supabase.from("events").select("gen_event_id, league_id").eq("id", id).maybeSingle();
    const { error } = await supabase.from("events").delete().eq("id", id);
    if (error) throw new Error(error.message);
    if (ev?.gen_event_id) await supabase.from("gen_events").delete().eq("id", ev.gen_event_id);
    revalidateEvent(id);
    // a league volume's event goes back to its league, where the emptied slot can be refilled
    redirect(ev?.league_id ? `/admin/liga/${ev.league_id}` : "/admin/events");
  });
}

/** One button for both event types: dispatches to the mabar or kompetisi reset by the event's own type. */
export async function resetEvent(state: ActionState, fd: FormData): Promise<ActionState> {
  let type: string | null = null;
  const err = await guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const id = str(fd, "event_id");
    const { data: event } = await supabase.from("events").select("type").eq("id", id).maybeSingle();
    if (!event) throw new Error("Event tidak ditemukan");
    type = event.type;
  });
  if (err) return err;
  return type === "mabar" ? resetMabarEvent(state, fd) : resetCompetition(state, fd);
}

// ---------------------------------------------------------------- teams & groups

export async function addTeam(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const id = str(fd, "event_id");
    const data = await load(supabase, id);
    assertEditableRoster(data);
    const p1 = str(fd, "p1");
    const p2 = str(fd, "p2");
    if (!p1 || !p2 || p1 === p2) throw new Error("Pilih dua pemain yang berbeda.");
    if (data.teams.length >= data.event.num_teams) throw new Error(`Format hanya untuk ${data.event.num_teams} tim.`);
    await insertTeams(supabase, id, [{ p1, p2 }]);
    revalidateEvent(id);
  });
}

/** "Ambil dari Reclub" on an already-created event: one team per Reclub pair. Pairs that clash with
 *  an existing team's player, or that don't fit the format's team count, are silently skipped. */
export async function importReclubTeams(eventId: string, pairs: { p1: string; p2: string }[]) {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const data = await load(supabase, eventId);
    assertEditableRoster(data);
    const used = new Set(data.teams.flatMap((t) => t.players.map((p) => p.id)));
    const room = Math.max(0, data.event.num_teams - data.teams.length);
    const valid: { p1: string; p2: string }[] = [];
    for (const { p1, p2 } of pairs) {
      if (!p1 || !p2 || p1 === p2 || used.has(p1) || used.has(p2)) continue;
      used.add(p1);
      used.add(p2);
      valid.push({ p1, p2 });
    }
    const toAdd = valid.slice(0, room);
    if (toAdd.length) await insertTeams(supabase, eventId, toAdd);
    revalidateEvent(eventId);
    return { added: toAdd.length, skipped: pairs.length - toAdd.length };
  });
}

export async function removeTeam(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const id = str(fd, "event_id");
    assertEditableRoster(await load(supabase, id));
    const { error } = await supabase.from("comp_teams").delete().eq("id", str(fd, "team_id")).eq("event_id", id);
    if (error) throw new Error(error.message);
    revalidateEvent(id);
  });
}

export async function shuffleGroups(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const id = str(fd, "event_id");
    const data = await load(supabase, id);
    assertEditableRoster(data);
    const groups = splitIntoGroups(data.teams.map((t) => t.id), data.event.num_groups);
    for (let i = 0; i < groups.length; i++) {
      if (groups[i].length) await supabase.from("comp_teams").update({ group_label: groupLabel(i) }).in("id", groups[i]);
    }
    revalidateEvent(id);
  });
}

/** Manual move: form fields `group_<teamId>` = label. */
export async function saveGroups(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const id = str(fd, "event_id");
    const data = await load(supabase, id);
    assertEditableRoster(data);
    for (const t of data.teams) {
      const label = str(fd, `group_${t.id}`) || null;
      if (label !== t.group_label) await supabase.from("comp_teams").update({ group_label: label }).eq("id", t.id);
    }
    revalidateEvent(id);
  });
}
