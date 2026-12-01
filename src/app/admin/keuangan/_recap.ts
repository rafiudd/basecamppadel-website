import type { Supa } from "@/lib/server/action";
import { loadEventFinance } from "@/app/admin/events/_finance";
import { loadClassFinances } from "@/app/admin/kelas/_finance";
import { buildMonthRecap, monthBounds, shiftMonth, type MonthRecap, type RecapEvent } from "@/lib/financeRecap";

/** The month's events and class schedules with their Keuangan totals, plus the recap (helper, not an action). */
export async function loadMonthRecap(supabase: Supa, month: string): Promise<{ events: RecapEvent[]; recap: MonthRecap }> {
  const [events, previous] = await Promise.all([loadMonthRows(supabase, month), loadMonthRows(supabase, shiftMonth(month, -1))]);
  return { events, recap: buildMonthRecap(month, events, previous.reduce((s, e) => s + e.income, 0)) };
}

/** Events and class schedules dated in the month, oldest first. */
async function loadMonthRows(supabase: Supa, month: string): Promise<RecapEvent[]> {
  const [events, classes] = await Promise.all([loadMonthEvents(supabase, month), loadMonthClasses(supabase, month)]);
  return [...events, ...classes].sort((a, b) => a.date.localeCompare(b.date));
}

const venueNames = async (supabase: Supa, ids: (string | null)[]) => {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (!unique.length) return new Map<string, string>();
  const { data } = await supabase.from("venues").select("id, name").in("id", unique);
  return new Map((data ?? []).map((v) => [v.id, v.name]));
};

/** Every event dated in the month, each computed exactly like its Keuangan tab. */
async function loadMonthEvents(supabase: Supa, month: string): Promise<RecapEvent[]> {
  const { start, end } = monthBounds(month);
  const { data: events } = await supabase.from("events").select("*").gte("event_date", start).lte("event_date", end).order("event_date");
  if (!events?.length) return [];

  const courtIds = [...new Set(events.flatMap((e) => e.court_ids ?? []))];
  const [{ data: courts }, { data: rates }, venues] = await Promise.all([
    courtIds.length ? supabase.from("courts").select("*").in("id", courtIds) : Promise.resolve({ data: [] }),
    courtIds.length ? supabase.from("court_hour_rates").select("*").in("court_id", courtIds) : Promise.resolve({ data: [] }),
    venueNames(supabase, events.map((e) => e.venue_id)),
  ]);

  return Promise.all(
    events.map(async (ev): Promise<RecapEvent> => {
      const evCourts = (courts ?? []).filter((c) => (ev.court_ids ?? []).includes(c.id));
      const evRates = (rates ?? []).filter((r) => evCourts.some((c) => c.id === r.court_id));
      const { summary, payers } = await loadEventFinance(supabase, ev, evCourts, evRates);
      return {
        id: ev.id,
        href: `/admin/events/${ev.id}?view=keuangan`,
        title: ev.title,
        date: ev.event_date as string,
        venue: ev.venue_id ? (venues.get(ev.venue_id) ?? null) : null,
        type: ev.type,
        payers: payers.length,
        income: summary.received,
        expense: summary.expense,
        net: summary.net,
        unpaidCount: summary.unpaidCount,
        unpaidAmount: summary.unpaidAmount,
      };
    }),
  );
}

/** Every class schedule whose first session is in the month (cancelled ones left out), computed like the class page. */
async function loadMonthClasses(supabase: Supa, month: string): Promise<RecapEvent[]> {
  const { start, end } = monthBounds(month);
  const { data: schedules } = await supabase.from("class_schedules").select("*").gte("start_date", start).lte("start_date", end).order("start_date");
  const active = (schedules ?? []).filter((s) => s.status !== "cancelled");
  if (!active.length) return [];

  const classIds = [...new Set(active.map((s) => s.class_id))];
  const [{ data: classes }, venues] = await Promise.all([
    supabase.from("classes").select("id, title, price, total_sessions, duration_per_session, default_coach_id").in("id", classIds),
    venueNames(supabase, active.map((s) => s.venue_id)),
  ]);
  const finances = await loadClassFinances(supabase, active, classes ?? []);

  return active.flatMap((s): RecapEvent[] => {
    const f = finances.get(s.id);
    const cls = (classes ?? []).find((c) => c.id === s.class_id);
    if (!f || !cls) return [];
    return [
      {
        id: s.id,
        href: `/admin/kelas/${s.class_id}`,
        title: cls.title,
        detail: s.dates_label || null,
        date: s.start_date,
        venue: s.venue_id ? (venues.get(s.venue_id) ?? null) : null,
        type: "kelas",
        payers: f.payers,
        income: f.summary.received,
        expense: f.summary.expense,
        net: f.summary.net,
        unpaidCount: f.summary.unpaidCount,
        unpaidAmount: f.summary.unpaidAmount,
      },
    ];
  });
}
