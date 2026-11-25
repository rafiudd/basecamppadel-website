import type { createClient } from "@/lib/supabase/server";
import { fetchReclubClubMeets, fetchReclubMeet, RECLUB_CLUB_SLUG } from "./reclub";
import type { ReclubMeet } from "@/lib/reclub";

type DbClient = Awaited<ReturnType<typeof createClient>>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type SyncedMeetResult = {
  meet: ReclubMeet;
  participantCount: number;
  confirmedCount: number;
};

/**
 * Fetches a single Reclub meet by code or URL and saves/updates its snapshot
 * in `reclub_meets` and `reclub_meet_participants`.
 */
export async function syncReclubMeetByCode(
  supabase: DbClient,
  input: string,
  clubSlug: string | null = RECLUB_CLUB_SLUG,
): Promise<SyncedMeetResult> {
  const meet = await fetchReclubMeet(input);
  const now = new Date().toISOString();

  const confirmedCount = meet.participants.filter((p) => p.status === "confirmed").length;
  const waitlistCount = meet.participants.filter((p) => p.status === "waitlisted").length;
  const invitedCount = meet.participants.filter((p) => p.status === "invited").length;
  const requestCount = meet.participants.filter((p) => p.status === "requested").length;

  const { error: meetErr } = await supabase.from("reclub_meets").upsert(
    {
      code: meet.code,
      url: meet.url,
      name: meet.name,
      date: meet.date,
      time: meet.time,
      duration_hours: meet.durationHours,
      fee_amount: meet.feeAmount,
      quota: meet.quota,
      venue_name: meet.venueName,
      club_slug: clubSlug,
      is_past: meet.isPast,
      confirmed_count: confirmedCount,
      waitlist_count: waitlistCount,
      invited_count: invitedCount,
      request_count: requestCount,
      last_synced_at: now,
    },
    { onConflict: "code" },
  );
  if (meetErr) throw new Error(meetErr.message);

  // Deduplicate by reclubUserId just in case Reclub payload repeats an entry
  const uniqueParticipants = new Map<number, (typeof meet.participants)[number]>();
  for (const p of meet.participants) {
    uniqueParticipants.set(p.reclubUserId, p);
  }
  const partList = [...uniqueParticipants.values()];

  if (partList.length > 0) {
    const rows = partList.map((p) => ({
      meet_code: meet.code,
      meet_date: meet.date,
      meet_time: meet.time,
      meet_name: meet.name,
      venue_name: meet.venueName,
      reclub_user_id: p.reclubUserId,
      name: p.name,
      username: p.username,
      gender: p.gender,
      image_url: p.imageUrl,
      status: p.status,
      is_host: p.isHost,
      team: p.team,
      synced_at: now,
    }));

    const { error: partErr } = await supabase
      .from("reclub_meet_participants")
      .upsert(rows, { onConflict: "meet_code, reclub_user_id" });
    if (partErr) throw new Error(partErr.message);
  }

  // Remove participants who left the meet since the previous sync
  const { data: existingRows } = await supabase
    .from("reclub_meet_participants")
    .select("id, reclub_user_id")
    .eq("meet_code", meet.code);
  const currentIds = new Set(partList.map((p) => p.reclubUserId));
  const staleIds = (existingRows ?? [])
    .filter((r) => !currentIds.has(r.reclub_user_id))
    .map((r) => r.id);
  if (staleIds.length > 0) {
    await supabase.from("reclub_meet_participants").delete().in("id", staleIds);
  }

  return {
    meet,
    participantCount: partList.length,
    confirmedCount,
  };
}

/**
 * Fetches all upcoming meets for Basecamp Padel's Reclub club and archives each one.
 * Uses a short delay between meet requests to stay friendly to Reclub.
 */
export async function syncReclubClub(supabase: DbClient, slug = RECLUB_CLUB_SLUG) {
  const clubMeets = await fetchReclubClubMeets(slug);
  let synced = 0;
  const errors: { code: string; error: string }[] = [];

  for (let i = 0; i < clubMeets.length; i++) {
    const m = clubMeets[i];
    try {
      await syncReclubMeetByCode(supabase, m.code, slug);
      synced++;
    } catch (err: unknown) {
      errors.push({
        code: m.code,
        error: err instanceof Error ? err.message : "Gagal sync meet",
      });
    }
    if (i < clubMeets.length - 1) await sleep(200);
  }

  return {
    clubSlug: slug,
    totalMeets: clubMeets.length,
    syncedMeets: synced,
    errors,
    syncedAt: new Date().toISOString(),
  };
}

export type SyncEventResult = {
  code: string;
  confirmedCount: number;
  participantCount: number;
  addedToRoster: number;
  syncedAt: string;
};

/**
 * Shared sync logic for a single web event linked to a Reclub meet (used by BOTH the
 * admin "Sinkron sekarang" buttons and the `/api/cron/reclub-sync` cron endpoint):
 * 1. Pulls latest meet + all participant statuses into `reclub_meets` & `reclub_meet_participants`.
 * 2. Updates `events.reclub_last_synced_at`.
 * 3. While the event is still `draft` (Mabar), auto-adds any `confirmed` Reclub participants
 *    who are already linked to a web `players` record into `gen_participants`.
 */
export async function syncEventFromReclub(
  supabase: DbClient,
  eventId: string,
): Promise<SyncEventResult> {
  const { data: ev, error: evErr } = await supabase
    .from("events")
    .select("id, type, status, gen_event_id, reclub_meet_code")
    .eq("id", eventId)
    .maybeSingle();
  if (evErr) throw new Error(evErr.message);
  if (!ev?.reclub_meet_code) throw new Error("Event ini belum tertaut ke meet Reclub.");

  const res = await syncReclubMeetByCode(supabase, ev.reclub_meet_code);
  const now = new Date().toISOString();

  await supabase
    .from("events")
    .update({ reclub_last_synced_at: now })
    .eq("id", eventId);

  let addedToRoster = 0;

  if (ev.status === "draft" && ev.type === "mabar" && ev.gen_event_id) {
    const confirmedReclubIds = res.meet.participants
      .filter((p) => p.status === "confirmed")
      .map((p) => p.reclubUserId);

    if (confirmedReclubIds.length > 0) {
      const [{ data: linkedPlayers }, { data: existingRoster }] = await Promise.all([
        supabase
          .from("players")
          .select("id, name, reclub_user_id")
          .in("reclub_user_id", confirmedReclubIds),
        supabase
          .from("gen_participants")
          .select("player_id")
          .eq("event_id", ev.gen_event_id),
      ]);

      const alreadyInRoster = new Set(
        (existingRoster ?? []).map((r) => r.player_id).filter(Boolean),
      );
      const toInsert = (linkedPlayers ?? [])
        .filter((p) => !alreadyInRoster.has(p.id))
        .map((p) => ({
          event_id: ev.gen_event_id as string,
          player_id: p.id,
          display_name: p.name,
        }));

      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from("gen_participants").insert(toInsert);
        if (!insErr) addedToRoster = toInsert.length;
      }
    }
  }

  return {
    code: res.meet.code,
    confirmedCount: res.confirmedCount,
    participantCount: res.participantCount,
    addedToRoster,
    syncedAt: now,
  };
}
