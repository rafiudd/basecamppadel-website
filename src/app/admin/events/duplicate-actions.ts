"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/lib/actionState";
import type { CompEvent } from "@/lib/database.types";
import { normalizePrep } from "@/lib/eventPrep";
import { durationOrError, duplicatePrep, type DuplicateCopy } from "@/lib/eventDuplicate";
import { guard, int, revalidateEvent, str, type Supa } from "./_shared";
import { insertTeams, readDetails, slugify } from "./_event";

/**
 * "Duplikat event": a new event from an existing one. The dialog posts the details (same fields as
 * Reclub) plus `copy_*` flags; format, scoring and preset always come along. The venue starts as
 * "Belum booked", the coach needs confirming again, and the copy stays unpublished until the admin
 * checks it. League links, live links, schedule and scores are never copied.
 */
export async function duplicateEvent(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const { data: source } = await supabase.from("events").select("*").eq("id", str(fd, "source_id")).maybeSingle();
    if (!source) throw new Error("Event asal tidak ditemukan.");

    const copy: DuplicateCopy = {
      coach: fd.has("copy_coach"),
      items: fd.has("copy_items"),
      expenses: fd.has("copy_expenses"),
      participants: fd.has("copy_participants"),
    };
    const details = readDetails(fd);
    const end = str(fd, "end_time");
    if (end) {
      if (!details.start_time) throw new Error("Isi jam mulai dulu.");
      const duration = durationOrError(details.start_time, end);
      if ("error" in duration) throw new Error(duration.error);
      details.duration_hours = duration.hours;
    }
    const quota = source.type === "mabar" ? int(fd, "quota", 0) || null : null;
    if (quota !== null && quota < 4) throw new Error("Kuota minimal 4 pemain.");

    const sourcePrep = normalizePrep(source.prep);
    const { data: coach } = copy.coach && sourcePrep.coach_id
      ? await supabase.from("coaches").select("rate_per_hour").eq("id", sourcePrep.coach_id).maybeSingle()
      : { data: null };
    const prep = duplicatePrep(sourcePrep, copy, Number(coach?.rate_per_hour) || 0);

    const fields = {
      ...details,
      published: false,
      prep,
      slug: slugify(details.title),
      type: source.type,
      price: source.price,
      whatsapp_url: source.whatsapp_url,
      match_minutes: source.match_minutes,
      point_preset_id: source.point_preset_id,
      points: source.points,
      mabar_points: source.mabar_points,
    };

    const id =
      source.type === "mabar"
        ? await duplicateMabar(supabase, source, { ...fields, quota }, copy.participants)
        : await duplicateKompetisi(supabase, source, fields, copy.participants);

    if (copy.expenses) await copyExpenses(supabase, source.id, id);
    revalidateEvent(id);
    redirect(`/admin/events/${id}`);
  });
}

type DuplicateFields = Partial<CompEvent> & { title: string; slug: string };

async function duplicateMabar(supabase: Supa, source: CompEvent, fields: DuplicateFields, withPlayers: boolean) {
  if (!source.mabar_format) throw new Error("Format mabar event asal tidak ditemukan.");
  const { data: people } = withPlayers && source.gen_event_id
    ? await supabase.from("gen_participants").select("player_id, display_name, team_no").eq("event_id", source.gen_event_id).eq("active", true).order("created_at")
    : { data: [] };
  const players = people ?? [];
  if (fields.quota && players.length > fields.quota) throw new Error(`Peserta yang disalin (${players.length}) melebihi kuota (${fields.quota}).`);

  const { data: gen, error: genErr } = await supabase
    .from("gen_events")
    .insert({ title: fields.title, format: source.mabar_format, court_ids: fields.court_ids ?? [] })
    .select("id")
    .single();
  if (genErr) throw new Error(genErr.message);
  const undo = () => supabase.from("gen_events").delete().eq("id", gen.id);

  if (players.length) {
    // fields picked one by one: the Mongo adapter returns `id` even when not selected, and a copied id would clash
    const rows = players.map((p) => ({ event_id: gen.id, player_id: p.player_id, display_name: p.display_name, team_no: p.team_no }));
    const { error } = await supabase.from("gen_participants").insert(rows);
    if (error) {
      await undo();
      throw new Error(error.message);
    }
  }

  const { data: event, error } = await supabase
    .from("events")
    .insert({
      ...fields,
      mabar_format: source.mabar_format,
      rounds: source.rounds,
      score_mode: source.score_mode,
      points_target: source.points_target,
      gen_event_id: gen.id,
    })
    .select("id")
    .single();
  if (error) {
    await undo();
    throw new Error(error.message);
  }
  return event.id as string;
}

async function duplicateKompetisi(supabase: Supa, source: CompEvent, fields: DuplicateFields, withTeams: boolean) {
  const { data: event, error } = await supabase
    .from("events")
    .insert({
      ...fields,
      num_teams: source.num_teams,
      num_groups: source.num_groups,
      advance_per_group: source.advance_per_group,
      ko_start: source.ko_start,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  if (!withTeams) return event.id as string;

  const [{ data: teams }, { data: links }] = await Promise.all([
    supabase.from("comp_teams").select("id, group_label").eq("event_id", source.id).order("created_at"),
    supabase.from("comp_team_players").select("team_id, player_id, slot").eq("event_id", source.id),
  ]);
  const pairs = (teams ?? []).flatMap((t) => {
    const of = (slot: number) => links?.find((l) => l.team_id === t.id && l.slot === slot)?.player_id;
    const p1 = of(1);
    const p2 = of(2);
    return p1 && p2 ? [{ p1, p2, group: t.group_label }] : [];
  });
  try {
    await insertTeams(supabase, event.id, pairs);
  } catch (e) {
    await supabase.from("events").delete().eq("id", event.id);
    throw e;
  }
  return event.id as string;
}

/** The source's manual expense lines (Keuangan tab) onto the copy; court rental and coach fee are computed. */
async function copyExpenses(supabase: Supa, sourceId: string, eventId: string) {
  const { data: lines } = await supabase.from("event_transactions").select("label, amount").eq("event_id", sourceId).eq("type", "expense");
  if (!lines?.length) return;
  const { error } = await supabase
    .from("event_transactions")
    .insert(lines.map((l) => ({ event_id: eventId, type: "expense" as const, label: l.label, amount: l.amount })));
  if (error) throw new Error(`Event sudah dibuat, tapi pengeluaran gagal disalin: ${error.message}`);
}
