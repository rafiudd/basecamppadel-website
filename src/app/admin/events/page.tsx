import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { ChipTabs } from "@/components/ui/Tabs";
import { EventList, type EventRow } from "@/components/admin/event/EventList";
import { EventCalendar, type CalendarEvent } from "@/components/admin/event/EventCalendar";
import { FinishAllActiveMabarButton } from "@/components/admin/event/FinishAllActiveMabarButton";
import { LeagueFilter } from "@/components/admin/event/LeagueFilter";
import { LinkPagination } from "@/components/ui/Pagination";
import { formatSessionDay } from "@/lib/format";
import { eventFormatLabel } from "@/lib/events";
import { normalizePrep, prepStatus } from "@/lib/eventPrep";
import { monthGrid, monthKey, monthOf, parseMonth, todayWib, type YearMonth } from "@/lib/calendar";

type Filter = "semua" | "mabar" | "kompetisi" | "liga";
type View = "daftar" | "kalender";

const FILTER_LABEL: Record<Filter, string> = { semua: "Semua", mabar: "Mabar", kompetisi: "Kompetisi", liga: "Liga" };
const PAGE_SIZE = 25;

export default async function EventsAdmin({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; league?: string; page?: string; view?: string; month?: string }>;
}) {
  const { type, league, page: pageParam, view: viewParam, month: monthParam } = await searchParams;
  const view: View = viewParam === "kalender" ? "kalender" : "daftar";
  const supabase = await createClient();
  const [{ data: metaEvents }, { data: venues }, { data: leagues }, { data: activeMabar }] = await Promise.all([
    supabase.from("events").select("id, type, league_id, event_date").order("created_at", { ascending: false }),
    supabase.from("venues").select("id, name"),
    supabase.from("leagues").select("id, name").order("created_at", { ascending: false }),
    supabase.from("events").select("id").eq("type", "mabar").eq("status", "active"),
  ]);
  const leagueIds = new Set((leagues ?? []).map((l) => l.id));
  const venueName = new Map((venues ?? []).map((v) => [v.id, v.name]));

  const filter: Filter = type === "kompetisi" || type === "mabar" || type === "liga" ? type : "semua";
  const leagueFilter = filter === "liga" && league && leagueIds.has(league) ? league : "";

  const validLeagueId = (lid?: string | null) => (lid && leagueIds.has(lid) ? lid : null);
  const matchesMeta = (e: { type: string; league_id?: string | null }, t: Filter) =>
    t === "semua" || (t === "liga" ? !!validLeagueId(e.league_id) : e.type === t);

  const shownMeta = (metaEvents ?? []).filter(
    (e) => matchesMeta(e, filter) && (!leagueFilter || validLeagueId(e.league_id) === leagueFilter),
  );

  const leagueOptions = (leagues ?? []).map((l) => ({
    id: l.id,
    name: l.name,
    count: (metaEvents ?? []).filter((e) => validLeagueId(e.league_id) === l.id).length,
  }));

  const tabs = (["semua", "mabar", "kompetisi", "liga"] as const).map((t) => ({
    value: t,
    label: `${FILTER_LABEL[t]} ${(metaEvents ?? []).filter((e) => matchesMeta(e, t)).length}`,
    href: buildHref({ type: t === "semua" ? undefined : t, view, month: monthParam }),
  }));

  /** Applies the type / league tab to an events query. */
  function withFilter<Q extends { eq(col: string, v: string): Q; in(col: string, v: string[]): Q }>(q: Q): Q {
    if (filter === "kompetisi" || filter === "mabar") return q.eq("type", filter);
    if (filter === "liga") return leagueFilter ? q.eq("league_id", leagueFilter) : q.in("league_id", Array.from(leagueIds));
    return q;
  }

  const today = todayWib();
  const shown = parseMonth(monthParam) ?? monthOf(today);

  let pageRows: EventRow[] = [];
  let calendarEvents: CalendarEvent[] = [];
  let totalPages = 1;
  let page = 1;

  if (view === "kalender") {
    const grid = monthGrid(shown);
    const { data: monthEvents } = await withFilter(
      supabase
        .from("events")
        .select("id, type, title, event_date, start_time, venue_id, status, league_id, prep")
        .gte("event_date", grid[0])
        .lte("event_date", grid[grid.length - 1]),
    )
      .order("event_date")
      .order("start_time", { nullsFirst: true });
    calendarEvents = (monthEvents ?? []).map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      date: e.event_date!,
      time: e.start_time ? e.start_time.slice(0, 5).replace(":", ".") : null,
      venue: (e.venue_id && venueName.get(e.venue_id)) || null,
      status: e.status,
      isLeague: !!validLeagueId(e.league_id),
      // readiness only matters for what is still ahead
      prep: e.event_date! >= today && e.status !== "finished" ? prepStatus(normalizePrep(e.prep)) : null,
    }));
  } else {
    totalPages = Math.max(1, Math.ceil(shownMeta.length / PAGE_SIZE));
    page = Math.min(Math.max(1, Number(pageParam) || 1), totalPages);
    const offset = (page - 1) * PAGE_SIZE;
    const { data: pageEvents } = await withFilter(
      supabase
        .from("events")
        .select("id, type, title, event_date, start_time, venue_id, status, league_id, match_format, game_format, target_points, points_type"),
    )
      .order("created_at", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);
    pageRows = (pageEvents ?? []).map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      format: eventFormatLabel(e),
      date: e.event_date ? formatSessionDay(e.event_date) : "—",
      venue: (e.venue_id && venueName.get(e.venue_id)) || "—",
      status: e.status,
      leagueId: e.league_id && leagueIds.has(e.league_id) ? e.league_id : null,
    }));
  }

  const hrefFor = (p: number) => buildHref({ type, league, page: p > 1 ? String(p) : undefined });
  const monthHref = (m?: YearMonth) => buildHref({ type, league, view: "kalender", month: m && monthKey(m) });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Event"
        description="Semua mabar dan kompetisi. Live match dan link OBS selalu nempel ke satu event."
        actions={
          <div className="flex items-center gap-2">
            <FinishAllActiveMabarButton count={activeMabar?.length ?? 0} />
            <Link href="/admin/events/new" className="btn btn-coral tracking-button no-underline text-ink whitespace-nowrap">+ Buat Event</Link>
          </div>
        }
      />
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <ChipTabs value={filter} options={tabs} />
        <div className="flex flex-wrap items-center gap-3">
          {filter === "liga" && <LeagueFilter leagues={leagueOptions} value={leagueFilter} />}
          <nav aria-label="Tampilan" className="inline-flex gap-1 p-1 rounded-tile bg-ink-3">
            {(["daftar", "kalender"] as const).map((v) => (
              <Link
                key={v}
                href={buildHref({ type, league, view: v, month: monthParam })}
                aria-current={view === v ? "page" : undefined}
                className={`no-underline inline-flex items-center min-h-10 px-4 rounded-lg text-sm font-semibold ${
                  view === v ? "bg-volt text-ink" : "text-snow/80"
                }`}
              >
                {v === "daftar" ? "Daftar" : "Kalender"}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      {view === "kalender" ? (
        <EventCalendar
          month={shown}
          today={today}
          events={calendarEvents}
          undatedCount={shownMeta.filter((e) => !e.event_date).length}
          monthHref={monthHref}
          listHref={buildHref({ type, league })}
        />
      ) : (
        <>
          <EventList rows={pageRows} />
          <LinkPagination page={page} totalPages={totalPages} hrefFor={hrefFor} />
        </>
      )}
    </div>
  );
}

/** /admin/events URL carrying only the params that differ from the defaults. */
function buildHref(p: { type?: string; league?: string; page?: string; view?: string; month?: string }) {
  const params = new URLSearchParams();
  if (p.type) params.set("type", p.type);
  if (p.type === "liga" && p.league) params.set("league", p.league);
  if (p.view === "kalender") {
    params.set("view", "kalender");
    if (p.month) params.set("month", p.month);
  }
  if (p.page) params.set("page", p.page);
  const qs = params.toString();
  return qs ? `/admin/events?${qs}` : "/admin/events";
}
