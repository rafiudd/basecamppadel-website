import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadCompetition, type CompetitionData } from "@/lib/compData";
import { loadMabarRounds } from "@/lib/mabar";
import { formatDateShortIndo, formatSessionDay } from "@/lib/format";
import { normalizePrep, prepContext, prepStatus, type PrepContext } from "@/lib/eventPrep";
import { EventHeader } from "@/components/admin/event/EventHeader";
import { EventRealtime } from "@/components/admin/event/EventRealtime";
import { KompetisiTabs, validCompTab, type CompTab } from "@/components/admin/event/kompetisi/KompetisiTabs";
import { MabarDetail } from "@/components/admin/event/mabar/MabarDetail";
import { KeuanganTab } from "@/components/admin/event/KeuanganTab";
import { EventPesertaTab, type PesertaRow } from "@/components/admin/event/EventPesertaTab";
import type { InviteEventOption, InvitePlayerCandidate } from "@/components/admin/event/InvitePlayersModal";
import { pinLabelForLevel } from "@/lib/crm";
import { daysBetweenDates } from "@/lib/reclubArchive";
import { nextPinLevel, type PlayerLevelName } from "@/lib/pinJourney";
import { LEVEL_PIN } from "@/lib/coaching";
import { PersiapanTab } from "@/components/admin/event/prep/PersiapanTab";
import { loadPrepOptions } from "@/app/admin/events/_prep";
import { loadDuplicateInfo } from "@/app/admin/events/_duplicate";
import { getParticipantCount } from "@/app/admin/events/_event";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import type { CompEvent, Court, CourtHourRate } from "@/lib/database.types";

/** Most recent score-log entries shown on the Match tab. */
const SCORE_LOG_LIMIT = 200;

export default async function EventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; view?: string }>;
}) {
  const { id } = await params;
  const { tab, view } = await searchParams;
  const supabase = await createClient();

  // 1. Lightweight initial query: render Header & Section Nav instantly (< 100ms)
  const [{ data: event }, { data: venues }, { data: courts }] = await Promise.all([
    supabase.from("events").select("*").eq("id", id).maybeSingle(),
    supabase.from("venues").select("*").eq("active", true).order("name"),
    supabase.from("courts").select("*").eq("active", true).order("name"),
  ]);
  if (!event) notFound();

  // League lookup if event is a volume of a league
  const { data: league } = event.league_id
    ? await supabase.from("leagues").select("id, name").eq("id", event.league_id).maybeSingle()
    : { data: null };

  const venueCourtIds = (courts ?? []).filter((c) => c.venue_id === event.venue_id).map((c) => c.id);
  const [{ data: hourRates }, duplicateInfo] = await Promise.all([
    venueCourtIds.length
      ? supabase.from("court_hour_rates").select("*").in("court_id", venueCourtIds)
      : Promise.resolve({ data: [] }),
    loadDuplicateInfo(supabase, event),
  ]);

  const venue = (venues ?? []).find((v) => v.id === event.venue_id);
  const dateLineStr = [
    event.event_date ? formatSessionDay(event.event_date) : null,
    event.start_time ? `${event.start_time.slice(0, 5)} WIB` : null,
    venue?.name,
  ]
    .filter(Boolean)
    .join(" · ");

  const section: Section =
    view === "keuangan" || view === "persiapan" || view === "peserta" ? view : "overview";
  const prepReady = prepStatus(normalizePrep(event.prep));

  return (
    <div className="flex flex-col gap-5">
      {event.status !== "finished" && <EventRealtime eventId={event.id} />}
      <EventHeader
        event={event}
        dateLine={dateLineStr || "Belum ada jadwal"}
        publicHref={event.published ? `/jadwal/${event.slug}` : null}
        venues={venues ?? []}
        courts={courts ?? []}
        back={league ? { href: `/admin/liga/${league.id}`, label: league.name } : undefined}
        leagueId={league?.id ?? null}
        hourRates={hourRates ?? []}
        duplicateInfo={duplicateInfo}
      />
      <EventSectionNav eventId={event.id} active={section} prepLabel={`${prepReady.readyCount}/${prepReady.total}`} />
      <Suspense key={`${section}-${tab ?? "default"}`} fallback={<EventContentSkeleton />}>
        {section === "persiapan" ? (
          <AsyncPersiapanContent
            event={event}
            venueName={venue?.name ?? null}
            context={prepContext({
              venueId: event.venue_id,
              venueName: venue?.name ?? null,
              courts: (courts ?? []).filter((c) => event.court_ids.includes(c.id)),
              hourRates: hourRates ?? [],
              eventDate: event.event_date,
              startTime: event.start_time,
              durationHours: event.duration_hours,
            })}
          />
        ) : section === "keuangan" ? (
          <AsyncKeuanganContent
            event={event}
            allCourts={courts ?? []}
            hourRates={hourRates ?? []}
          />
        ) : section === "peserta" ? (
          <AsyncPesertaContent event={event} venues={venues ?? []} />
        ) : event.type === "mabar" ? (
          <AsyncMabarContent event={event} />
        ) : (
          <AsyncKompetisiContent event={event} tab={validCompTab(tab)} />
        )}
      </Suspense>
    </div>
  );
}

/** Streaming tab content: Keuangan */
async function AsyncKeuanganContent({
  event,
  allCourts,
  hourRates,
}: {
  event: CompEvent;
  allCourts: Court[];
  hourRates: CourtHourRate[];
}) {
  const supabase = await createClient();
  const eventCourts = allCourts.filter((c) => event.court_ids.includes(c.id));
  const [{ data: transactions }, participantCount] = await Promise.all([
    supabase.from("event_transactions").select("*").eq("event_id", event.id).order("created_at"),
    getParticipantCount(supabase, event),
  ]);

  return (
    <KeuanganTab
      event={event}
      courts={eventCourts}
      hourRates={hourRates}
      transactions={transactions ?? []}
      participantCount={participantCount}
    />
  );
}

/** Streaming tab content: Persiapan */
async function AsyncPersiapanContent({
  event,
  context,
  venueName,
}: {
  event: CompEvent;
  context: PrepContext;
  venueName: string | null;
}) {
  const supabase = await createClient();
  const prep = normalizePrep(event.prep);
  // an inactive coach stays listed when this event already uses them
  const { coaches, picOptions } = await loadPrepOptions(supabase, prep.coach_id);
  return (
    <PersiapanTab
      key={JSON.stringify(prep)}
      eventId={event.id}
      eventTitle={event.title}
      eventDate={event.event_date}
      startTime={event.start_time}
      venueName={venueName}
      saved={prep}
      coaches={coaches}
      picOptions={picOptions}
      context={context}
    />
  );
}

/** Streaming tab content: Mabar */
async function AsyncMabarContent({ event }: { event: CompEvent }) {
  if (!event.gen_event_id) return <EmptyState>Data ronde mabar ini tidak ditemukan.</EmptyState>;
  const supabase = await createClient();
  const [data, { data: players }, { data: preset }] = await Promise.all([
    loadCompetition(supabase, { id: event.id }),
    supabase.from("players").select("id, name").eq("active", true).order("name"),
    event.point_preset_id
      ? supabase.from("point_presets").select("name").eq("id", event.point_preset_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!data) notFound();

  return (
    <MabarSection
      data={data}
      presetName={preset?.name ?? null}
      players={(players ?? []).map(({ id, name }) => ({ id, name }))}
    />
  );
}

/** Streaming tab content: Kompetisi */
async function AsyncKompetisiContent({
  event,
  tab,
}: {
  event: CompEvent;
  tab: CompTab;
}) {
  const supabase = await createClient();
  const shouldLoadScoreLog = tab === "match";

  const [data, { data: players }, { data: preset }, { data: scoreLog }] = await Promise.all([
    loadCompetition(supabase, { id: event.id }),
    supabase.from("players").select("id, name, gender, level, region").eq("active", true).order("name"),
    event.point_preset_id
      ? supabase.from("point_presets").select("name").eq("id", event.point_preset_id).maybeSingle()
      : Promise.resolve({ data: null }),
    shouldLoadScoreLog
      ? supabase
          .from("comp_score_log")
          .select("*")
          .eq("event_id", event.id)
          .order("created_at", { ascending: false })
          .limit(SCORE_LOG_LIMIT)
      : Promise.resolve({ data: [] }),
  ]);

  if (!data) notFound();

  return (
    <KompetisiTabs
      data={data}
      players={players ?? []}
      tab={tab}
      presetName={preset?.name ?? null}
      scoreLog={scoreLog ?? []}
    />
  );
}

type Section = "overview" | "peserta" | "persiapan" | "keuangan";

/** Streaming tab content: Peserta (Reclub + Web + Undangan) */
async function AsyncPesertaContent({
  event,
  venues,
}: {
  event: CompEvent;
  venues: { id: string; name: string }[];
}) {
  const supabase = await createClient();
  const todayYmd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

  const [
    { data: reclubParts },
    { data: webTeamPlayers },
    { data: genParts },
    { data: invitations },
    { data: players },
    { data: profiles },
    { data: upcomingEvents },
    { data: coachingPlayers },
    { data: coachingSessions },
    { data: allMabarPlayers },
  ] = await Promise.all([
    event.reclub_meet_code
      ? supabase.from("reclub_meet_participants").select("*").eq("meet_code", event.reclub_meet_code)
      : Promise.resolve({ data: [] }),
    supabase.from("comp_team_players").select("player_id").eq("event_id", event.id),
    event.gen_event_id
      ? supabase.from("gen_participants").select("player_id, name").eq("event_id", event.gen_event_id).eq("active", true)
      : Promise.resolve({ data: [] }),
    supabase.from("event_invitations").select("*").eq("event_id", event.id).order("sent_at", { ascending: false }),
    supabase.from("players").select("id, name, level, whatsapp, photo_url, reclub_user_id").eq("active", true).order("name"),
    supabase.from("profiles").select("player_id, email"),
    supabase.from("events").select("id, title, event_date, start_time, duration_hours, venue_id, price_amount, quota, reclub_meet_code, status").neq("status", "finished").order("event_date"),
    supabase.from("coaching_session_players").select("player_id, session_id, coach_notes"),
    supabase.from("coaching_sessions").select("id, session_date"),
    supabase.from("comp_team_players").select("player_id, event_id"),
  ]);

  const playerList = players ?? [];
  const playerById = new Map(playerList.map((p) => [p.id, p]));
  const playerByReclubId = new Map(
    playerList.filter((p) => p.reclub_user_id != null).map((p) => [p.reclub_user_id as number, p]),
  );
  const emailByPlayerId = new Map(
    (profiles ?? []).filter((pr) => pr.player_id).map((pr) => [pr.player_id as string, pr.email]),
  );
  const venueById = new Map(venues.map((v) => [v.id, v.name]));

  // Build unified Peserta rows
  const rows: PesertaRow[] = [];
  const registeredPlayerIds = new Set<string>();
  const registeredReclubIds = new Set<number>();

  for (const rp of reclubParts ?? []) {
    const linked = playerByReclubId.get(rp.reclub_user_id);
    if (linked) registeredPlayerIds.add(linked.id);
    registeredReclubIds.add(rp.reclub_user_id);
    rows.push({
      key: `reclub:${rp.reclub_user_id}`,
      name: rp.name,
      source: "Reclub",
      status: rp.status,
      playerId: linked?.id ?? null,
      playerName: linked?.name ?? null,
      reclubUserId: rp.reclub_user_id,
      reclubUsername: rp.username || null,
      invitationId: null,
      invitationChannel: null,
      invitationStatus: null,
      invitationTime: null,
      invitationError: null,
      note: null,
    });
  }

  // Web registrations (exclude those already represented via Reclub link)
  const webPlayerIds = new Set<string>([
    ...(webTeamPlayers ?? []).map((w) => w.player_id),
    ...(genParts ?? []).map((g) => g.player_id).filter((pid): pid is string => !!pid),
  ]);
  for (const pid of webPlayerIds) {
    if (registeredPlayerIds.has(pid)) continue;
    registeredPlayerIds.add(pid);
    const p = playerById.get(pid);
    if (!p) continue;
    rows.push({
      key: `web:${pid}`,
      name: p.name,
      source: "Web",
      status: "confirmed",
      playerId: p.id,
      playerName: p.name,
      reclubUserId: p.reclub_user_id ?? null,
      reclubUsername: null,
      invitationId: null,
      invitationChannel: null,
      invitationStatus: null,
      invitationTime: null,
      invitationError: null,
      note: "Didaftarkan admin",
    });
  }

  // Latest invitation per recipient (skip if they already registered on Reclub/Web)
  const invitedPlayerIds = new Set<string>();
  const seenInvKey = new Set<string>();
  for (const inv of invitations ?? []) {
    if (inv.player_id && registeredPlayerIds.has(inv.player_id)) continue;
    if (inv.reclub_user_id != null && registeredReclubIds.has(inv.reclub_user_id)) continue;
    const invKey = inv.player_id ? `p:${inv.player_id}` : `n:${inv.name}`;
    if (seenInvKey.has(invKey)) continue;
    seenInvKey.add(invKey);
    if (inv.player_id) invitedPlayerIds.add(inv.player_id);

    const p = inv.player_id ? playerById.get(inv.player_id) : undefined;
    rows.push({
      key: `inv:${inv.id}`,
      name: inv.name,
      source: "Undangan",
      status: "invited",
      playerId: inv.player_id,
      playerName: p?.name ?? null,
      reclubUserId: inv.reclub_user_id,
      reclubUsername: null,
      invitationId: inv.id,
      invitationChannel: inv.channel,
      invitationStatus: inv.status,
      invitationTime: inv.sent_at,
      invitationError: inv.error_message,
      note: null,
    });
  }

  // Candidates for InvitePlayersModal
  const sessionDateById = new Map((coachingSessions ?? []).map((s) => [s.id, s.session_date]));
  const coachingByPlayer = new Map<string, { count: number; lastDate: string | null; lastNote: string | null }>();
  for (const cp of coachingPlayers ?? []) {
    const dt = sessionDateById.get(cp.session_id) ?? null;
    const prev = coachingByPlayer.get(cp.player_id) ?? { count: 0, lastDate: null, lastNote: null };
    const isNewer = dt && (!prev.lastDate || dt > prev.lastDate);
    coachingByPlayer.set(cp.player_id, {
      count: prev.count + 1,
      lastDate: isNewer ? dt : prev.lastDate,
      lastNote: isNewer && cp.coach_notes ? cp.coach_notes : prev.lastNote,
    });
  }
  const mabarCountByPlayer = new Map<string, number>();
  for (const mp of allMabarPlayers ?? []) {
    mabarCountByPlayer.set(mp.player_id, (mabarCountByPlayer.get(mp.player_id) ?? 0) + 1);
  }

  const inviteCandidates: InvitePlayerCandidate[] = playerList.map((p) => {
    const cInfo = coachingByPlayer.get(p.id);
    const pinName = pinLabelForLevel(p.level);
    const nextLvl = p.level ? nextPinLevel(p.level as PlayerLevelName) : null;
    const nextPinName = nextLvl ? LEVEL_PIN[nextLvl] : null;
    const lastDate = cInfo?.lastDate ?? null;

    return {
      playerId: p.id,
      reclubUserId: p.reclub_user_id ?? null,
      name: p.name,
      photoUrl: p.photo_url,
      whatsapp: p.whatsapp,
      email: emailByPlayerId.get(p.id) ?? null,
      pinName,
      nextPinName,
      coachingCount: cInfo?.count ?? 0,
      mabarCount: mabarCountByPlayer.get(p.id) ?? 0,
      lastPlayedDate: lastDate,
      daysSinceLast: lastDate ? daysBetweenDates(lastDate, todayYmd) : null,
      avgScore: null,
      lastCoachName: null,
      lastCoachNote: cInfo?.lastNote ?? null,
      alreadyStatus: registeredPlayerIds.has(p.id)
        ? "registered"
        : invitedPlayerIds.has(p.id)
        ? "invited"
        : null,
    };
  });

  const confirmedCount = rows.filter((r) => r.status === "confirmed").length;
  const inviteEvents: InviteEventOption[] = (upcomingEvents ?? []).map((ev) => ({
    id: ev.id,
    title: ev.title,
    dateLabel: ev.event_date ? formatDateShortIndo(ev.event_date) : "",
    timeRange: ev.start_time ? ev.start_time.slice(0, 5) : "",
    venueName: ev.venue_id ? venueById.get(ev.venue_id) ?? "" : "",
    priceAmount: ev.price_amount ?? 0,
    remainingSlots:
      ev.id === event.id && ev.quota != null ? Math.max(0, ev.quota - confirmedCount) : ev.quota,
    reclubCode: ev.reclub_meet_code ?? null,
  }));

  return (
    <EventPesertaTab
      eventId={event.id}
      reclubCode={event.reclub_meet_code ?? null}
      reclubAutoSync={event.reclub_auto_sync ?? false}
      reclubLastSyncedAt={event.reclub_last_synced_at ?? null}
      quota={event.quota ?? null}
      rows={rows}
      webPlayers={playerList.map((p) => ({
        id: p.id,
        name: p.name,
        reclub_user_id: p.reclub_user_id ?? null,
      }))}
      inviteEvents={inviteEvents}
      inviteCandidates={inviteCandidates}
    />
  );
}

/** Event sections: Overview (the type-specific content), Peserta (Reclub + Web + Undangan), Persiapan (venue, coach, equipment), Keuangan (budget). */
function EventSectionNav({ eventId, active, prepLabel }: { eventId: string; active: Section; prepLabel: string }) {
  const base = "no-underline flex-1 basis-0 sm:flex-none sm:basis-auto rounded-tile min-h-11 px-4 sm:px-5 py-2 text-sm font-bold flex items-center justify-center gap-1.5";
  const items: { id: Section; label: string; href: string; extra?: string }[] = [
    { id: "overview", label: "Overview", href: `/admin/events/${eventId}` },
    { id: "peserta", label: "Peserta", href: `/admin/events/${eventId}?view=peserta` },
    { id: "persiapan", label: "Persiapan", href: `/admin/events/${eventId}?view=persiapan`, extra: prepLabel },
    { id: "keuangan", label: "Keuangan", href: `/admin/events/${eventId}?view=keuangan` },
  ];
  return (
    <nav className="flex gap-1.5 p-1 rounded-card bg-ink-3 w-full sm:w-fit" aria-label="Bagian event">
      {items.map((it) => (
        <Link key={it.id} href={it.href} aria-current={active === it.id ? "page" : undefined} className={`${base} ${active === it.id ? "bg-volt text-indigo" : "text-snow/85"}`}>
          {it.label}
          {it.extra && <span className="text-xs font-semibold opacity-70">{it.extra}</span>}
        </Link>
      ))}
    </nav>
  );
}

async function MabarSection({ data, presetName, players }: { data: CompetitionData; presetName: string | null; players: { id: string; name: string }[] }) {
  if (!data.event.gen_event_id) return <EmptyState>Data ronde mabar ini tidak ditemukan.</EmptyState>;
  const supabase = await createClient();
  const rounds = await loadMabarRounds(supabase, data.event.id, data.event.gen_event_id);
  return <MabarDetail data={{ event: data.event, ...rounds, courts: data.courts.map(({ id, name }) => ({ id, name })), players, presetName }} />;
}

function EventContentSkeleton() {
  return (
    <div className="flex flex-col gap-5 animate-pulse">
      <div className="flex gap-2">
        <Skeleton tone="dark" className="h-10 w-28 rounded-lg" />
        <Skeleton tone="dark" className="h-10 w-28 rounded-lg" />
        <Skeleton tone="dark" className="h-10 w-28 rounded-lg" />
        <Skeleton tone="dark" className="h-10 w-28 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Skeleton tone="dark" className="h-64 w-full rounded-2xl" />
        <Skeleton tone="dark" className="h-64 w-full rounded-2xl" />
      </div>
    </div>
  );
}

