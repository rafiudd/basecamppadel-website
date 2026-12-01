import { createClient } from "@/lib/supabase/server";
import { buildReclubPlayerProfiles, type ArchivedParticipantInput } from "@/lib/reclubArchive";
import {
  determineCrmStage,
  dominantTimeSlot,
  nextStepRecommendation,
  pinLabelForLevel,
  type CrmCard,
  type CrmHistoryItem,
} from "@/lib/crm";
import { formatDateShortIndo } from "@/lib/format";
import { CrmBoardClient } from "@/components/admin/crm/CrmBoardClient";

export const metadata = { title: "CRM Pemain — Admin Basecamp Padel" };

export default async function AdminCrmPage() {
  const supabase = await createClient();
  const todayYmd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

  const [
    { data: players },
    { data: profiles },
    { data: reclubParts },
    { data: events },
    { data: venues },
    { data: teamPlayers },
    { data: coachingSessions },
    { data: coachingPlayers },
    { data: crmLeads },
    { data: crmActivities },
  ] = await Promise.all([
    supabase
      .from("players")
      .select("id, name, gender, level, whatsapp, reclub_user_id, reclub_username, photo_url"),
    supabase.from("profiles").select("player_id, email"),
    supabase
      .from("reclub_meet_participants")
      .select("meet_code, meet_date, meet_time, meet_name, venue_name, reclub_user_id, name, username, gender, image_url, status")
      .eq("status", "confirmed"),
    supabase
      .from("events")
      .select("id, title, type, event_date, start_time, venue_id, status")
      .order("event_date", { ascending: false }),
    supabase.from("venues").select("id, name"),
    supabase.from("comp_team_players").select("event_id, player_id"),
    supabase.from("coaching_sessions").select("id, title, session_date, venue_name"),
    supabase.from("coaching_session_players").select("session_id, player_id"),
    supabase.from("crm_leads").select("*"),
    supabase.from("crm_activities").select("*").order("created_at", { ascending: false }).limit(500),
  ]);

  const venueNameById = new Map((venues ?? []).map((v) => [v.id, v.name]));
  const eventById = new Map((events ?? []).map((e) => [e.id, e]));
  const sessionById = new Map((coachingSessions ?? []).map((s) => [s.id, s]));
  const emailByPlayerId = new Map(
    (profiles ?? []).filter((p) => p.player_id).map((p) => [p.player_id as string, p.email]),
  );

  // Upcoming Mabar event for quick hint & "Undang Mabar" button
  const upcomingMabar = (events ?? [])
    .filter((e) => e.status !== "finished" && e.event_date && e.event_date >= todayYmd)
    .sort((a, b) => (a.event_date ?? "").localeCompare(b.event_date ?? ""))[0] ?? null;
  const upcomingHint = upcomingMabar?.event_date
    ? `Ada slot di ${upcomingMabar.title}, ${formatDateShortIndo(upcomingMabar.event_date)}.`
    : null;

  // Group Reclub rows by reclub_user_id
  const reclubRows = (reclubParts ?? []) as ArchivedParticipantInput[];
  const reclubProfiles = buildReclubPlayerProfiles(reclubRows, todayYmd);
  const reclubByUserId = new Map(reclubProfiles.map((r) => [r.reclubUserId, r]));
  const reclubEventsByUser = new Map<number, ArchivedParticipantInput[]>();
  for (const r of reclubRows) {
    const list = reclubEventsByUser.get(r.reclub_user_id);
    if (list) list.push(r);
    else reclubEventsByUser.set(r.reclub_user_id, [r]);
  }

  // Group web event & coaching participations by player_id
  const webEventsByPlayer = new Map<string, string[]>();
  for (const tp of teamPlayers ?? []) {
    const list = webEventsByPlayer.get(tp.player_id);
    if (list) list.push(tp.event_id);
    else webEventsByPlayer.set(tp.player_id, [tp.event_id]);
  }
  const coachingByPlayer = new Map<string, string[]>();
  for (const cp of coachingPlayers ?? []) {
    const list = coachingByPlayer.get(cp.player_id);
    if (list) list.push(cp.session_id);
    else coachingByPlayer.set(cp.player_id, [cp.session_id]);
  }

  // Group CRM leads & activities
  const leadByReclubId = new Map<number, (typeof crmLeads extends (infer U)[] | null ? U : never)>();
  for (const l of crmLeads ?? []) {
    if (l.reclub_user_id != null) leadByReclubId.set(l.reclub_user_id, l);
  }

  const cards: CrmCard[] = [];
  const coveredReclubIds = new Set<number>();

  // 1. All web players (including those linked to Reclub)
  for (const p of players ?? []) {
    if (p.reclub_user_id != null) coveredReclubIds.add(p.reclub_user_id);
    const rProf = p.reclub_user_id != null ? reclubByUserId.get(p.reclub_user_id) : undefined;
    const rList = p.reclub_user_id != null ? (reclubEventsByUser.get(p.reclub_user_id) ?? []) : [];
    const eIds = [...new Set(webEventsByPlayer.get(p.id) ?? [])];
    const sIds = [...new Set(coachingByPlayer.get(p.id) ?? [])];

    const history: CrmHistoryItem[] = [];
    const times: (string | null)[] = [];
    const venuesSet = new Set<string>();
    let mabarCount = 0;

    for (const eid of eIds) {
      const ev = eventById.get(eid);
      if (!ev) continue;
      if (ev.type === "mabar") mabarCount++;
      const vName = ev.venue_id ? venueNameById.get(ev.venue_id) : undefined;
      if (vName) venuesSet.add(vName);
      if (ev.start_time) times.push(ev.start_time.slice(0, 5));
      history.push({
        date: ev.event_date ?? "",
        title: vName ? `${ev.title} · ${vName}` : ev.title,
        sub: ev.type === "mabar" ? "Mabar" : "Kompetisi",
        kind: "event",
      });
    }

    for (const r of rList) {
      if (r.venue_name) venuesSet.add(r.venue_name);
      if (r.meet_time) times.push(r.meet_time);
      if (/mabar/i.test(r.meet_name)) mabarCount++;
      history.push({
        date: r.meet_date,
        title: r.venue_name ? `${r.meet_name} · ${r.venue_name}` : r.meet_name,
        sub: "Masuk dari Reclub",
        kind: "reclub",
      });
    }

    for (const sid of sIds) {
      const cs = sessionById.get(sid);
      if (!cs) continue;
      if (cs.venue_name) venuesSet.add(cs.venue_name);
      history.push({
        date: cs.session_date,
        title: cs.venue_name ? `${cs.title} · ${cs.venue_name}` : cs.title,
        sub: "Sesi coaching",
        kind: "event",
      });
    }

    for (const act of crmActivities ?? []) {
      const matchPlayer = act.player_id && act.player_id === p.id;
      const matchReclub = p.reclub_user_id != null && act.reclub_user_id === p.reclub_user_id;
      if (!matchPlayer && !matchReclub) continue;
      history.push({
        date: act.created_at.slice(0, 10),
        title: act.summary,
        sub: act.actor_name ? `oleh ${act.actor_name}` : "CRM",
        kind: act.type === "wa_sent" ? "wa" : act.type === "email_sent" ? "email" : act.type === "invited" ? "invited" : "note",
      });
    }

    history.sort((a, b) => b.date.localeCompare(a.date));
    const pinName = pinLabelForLevel(p.level);
    const stage = determineCrmStage({ pinName, mabarCount });
    const lastActivityDate = history[0]?.date || null;

    cards.push({
      key: `p:${p.id}`,
      playerId: p.id,
      reclubUserId: p.reclub_user_id ?? null,
      leadId: null,
      name: p.name,
      gender: p.gender,
      photoUrl: p.photo_url ?? rProf?.imageUrl ?? null,
      reclubUsername: p.reclub_username ?? rProf?.username ?? null,
      whatsapp: p.whatsapp ?? null,
      email: emailByPlayerId.get(p.id) ?? null,
      stage,
      mabarCount,
      coachingCount: sIds.length,
      pinName,
      level: p.level ?? null,
      preferredTime: dominantTimeSlot(times),
      venues: [...venuesSet].slice(0, 3),
      lastActivityDate,
      nextStep: nextStepRecommendation({ stage, mabarCount, pinName, upcomingHint }),
      history: history.slice(0, 20),
    });
  }

  // 2. Unlinked Reclub participants (already in archive, not yet in `players`)
  for (const r of reclubProfiles) {
    if (coveredReclubIds.has(r.reclubUserId)) continue;
    coveredReclubIds.add(r.reclubUserId);
    const rList = reclubEventsByUser.get(r.reclubUserId) ?? [];
    const lead = leadByReclubId.get(r.reclubUserId);
    const times = rList.map((x) => x.meet_time);
    const venuesSet = new Set(rList.map((x) => x.venue_name).filter(Boolean));
    const mabarCount = rList.filter((x) => /mabar/i.test(x.meet_name)).length;
    const stage = determineCrmStage({ pinName: null, mabarCount });

    const history: CrmHistoryItem[] = rList.map((x) => ({
      date: x.meet_date,
      title: x.venue_name ? `${x.meet_name} · ${x.venue_name}` : x.meet_name,
      sub: "Ikut meet Reclub",
      kind: "reclub",
    }));
    for (const act of crmActivities ?? []) {
      if (act.reclub_user_id !== r.reclubUserId) continue;
      history.push({
        date: act.created_at.slice(0, 10),
        title: act.summary,
        sub: act.actor_name ? `oleh ${act.actor_name}` : "CRM",
        kind: act.type === "wa_sent" ? "wa" : act.type === "note" ? "note" : "invited",
      });
    }
    history.sort((a, b) => b.date.localeCompare(a.date));

    cards.push({
      key: `r:${r.reclubUserId}`,
      playerId: null,
      reclubUserId: r.reclubUserId,
      leadId: lead?.id ?? null,
      name: r.name,
      gender: r.gender,
      photoUrl: r.imageUrl,
      reclubUsername: r.username || null,
      whatsapp: lead?.whatsapp ?? null,
      email: lead?.email ?? null,
      stage,
      mabarCount,
      coachingCount: 0,
      pinName: null,
      level: null,
      preferredTime: dominantTimeSlot(times),
      venues: [...venuesSet].slice(0, 3),
      lastActivityDate: history[0]?.date || r.lastMeetDate,
      nextStep: nextStepRecommendation({ stage, mabarCount, pinName: null, upcomingHint }),
      history: history.slice(0, 20),
    });
  }

  // 3. Manual leads & imported Reclub prospects (`crm_leads` not yet in `players` or `reclub_meet_participants`)
  for (const l of crmLeads ?? []) {
    if (l.player_id != null) continue;
    if (l.reclub_user_id != null && coveredReclubIds.has(l.reclub_user_id)) continue;
    const history: CrmHistoryItem[] = (crmActivities ?? [])
      .filter(
        (a) =>
          (a.meta as Record<string, unknown> | null)?.leadId === l.id ||
          (l.reclub_user_id != null && a.reclub_user_id === l.reclub_user_id),
      )
      .map((a) => ({
        date: a.created_at.slice(0, 10),
        title: a.summary,
        sub: a.actor_name ? `oleh ${a.actor_name}` : "CRM",
        kind: a.type === "wa_sent" ? ("wa" as const) : a.type === "note" ? ("note" as const) : ("invited" as const),
      }));
    cards.push({
      key: l.reclub_user_id != null ? `rl:${l.reclub_user_id}` : `l:${l.id}`,
      playerId: null,
      reclubUserId: l.reclub_user_id ?? null,
      leadId: l.id,
      name: l.name,
      gender: l.gender,
      photoUrl: l.photo_url ?? null,
      reclubUsername: l.reclub_username ?? null,
      whatsapp: l.whatsapp,
      email: l.email,
      stage: "new_reclub",
      mabarCount: 0,
      coachingCount: 0,
      pinName: null,
      level: null,
      preferredTime: null,
      venues: [],
      lastActivityDate: history[0]?.date ?? l.updated_at.slice(0, 10),
      nextStep: nextStepRecommendation({ stage: "new_reclub", mabarCount: 0, pinName: null, upcomingHint }),
      history: history.slice(0, 20),
    });
  }

  // Sort cards by most recent activity first
  cards.sort((a, b) => (b.lastActivityDate ?? "").localeCompare(a.lastActivityDate ?? ""));

  return (
    <CrmBoardClient
      cards={cards}
      upcomingMabar={
        upcomingMabar
          ? {
              id: upcomingMabar.id,
              title: upcomingMabar.title,
              dateLabel: upcomingMabar.event_date ? formatDateShortIndo(upcomingMabar.event_date) : "",
            }
          : null
      }
    />
  );
}
