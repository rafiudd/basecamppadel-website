/**
 * "Semua jadwal" (/agenda): mabar, kompetisi, liga volumes and class sessions in one dated agenda.
 * Everything comes from the database — published events, league volumes (an event with `league_id`)
 * and class schedules' `session_dates` — nothing is hardcoded.
 */
import { createClient } from "@/lib/supabase/server";
import { addDays } from "@/lib/classSchedule";
import { addHoursHHMM, courtLabel, eventDurationHours, eventPrice, formatRupiah } from "@/lib/format";
import { CATEGORY_LABELS } from "@/lib/kelasRules";
import { MABAR_FORMAT_LABEL } from "@/lib/eventFormats";
import type { ClassItem, ClassSchedule, CompEvent, GenFormat } from "@/lib/database.types";
import { loadLeagues, type LeagueWithVolumes } from "@/lib/leagues";

export type AgendaKind = "mabar" | "kompetisi" | "liga" | "kelas";

export type AgendaStatus =
  | "open" // registration open
  | "almost" // ≥ 85% full
  | "full"
  | "live"
  | "finished"
  | "running" // a class batch already under way — its later sessions
  | "new"; // a class batch whose first session is still ahead

export interface AgendaItem {
  /** Unique per row (a class schedule appears once per session date). */
  key: string;
  kind: AgendaKind;
  /** "YYYY-MM-DD" */
  date: string;
  /** "19:00", or null when the time isn't set yet. */
  start: string | null;
  end: string | null;
  title: string;
  /** Venue · court(s); "" when unknown. */
  place: string;
  /** Short format line: "Americano", "Fase grup · 16 tim", "Coach Rafi". */
  info: string;
  status: AgendaStatus;
  /** Seats/teams taken, for the progress bar. */
  fill: { current: number; capacity: number; unit: "pemain" | "tim" } | null;
  /** Extra line for liga volumes and class sessions. */
  note: string | null;
  price: string;
  href: string;
}

export interface AgendaLeague {
  slug: string;
  name: string;
  volumes: { label: string; date: string | null; state: "done" | "next" | "upcoming" }[];
}

export interface AgendaClassOpening {
  slug: string;
  title: string;
  category: string;
  pins: string[];
  startDate: string;
  sessions: number;
  coachName: string | null;
  seatsLeft: number;
}

export interface AgendaData {
  /** First day of the 7-day window. */
  start: string;
  today: string;
  days: string[];
  items: AgendaItem[];
  /** Date of the first item after the window (to point at when the window is empty). */
  nextDate: string | null;
  leagues: AgendaLeague[];
  classOpenings: AgendaClassOpening[];
}

export const AGENDA_DAYS = 7;

type Named = { id: string; name: string };
type EventRow = CompEvent & { duration_hours?: number | null };
type ClassRow = Pick<ClassItem, "id" | "slug" | "title" | "category" | "suitable_pins" | "capacity" | "price" | "total_sessions">;
type ScheduleRow = ClassSchedule & { venue_id?: string | null };

const hhmm = (t: string | null | undefined) => (t && /^\d{2}:\d{2}/.test(t) ? t.slice(0, 5) : null);
const nameMap = (rows: Named[] | null | undefined) => new Map((rows ?? []).map((r) => [r.id, r.name]));

function fillStatus(current: number, capacity: number): AgendaStatus {
  if (capacity > 0 && current >= capacity) return "full";
  if (capacity > 0 && current / capacity >= 0.85) return "almost";
  return "open";
}

/** Volumes of the leagues still running (some volume not finished), for the sidebar timeline. */
function runningLeagues(leagues: LeagueWithVolumes[], today: string): AgendaLeague[] {
  return leagues
    .map((l) => {
      const vols = [...l.volumes].sort((a, b) => a.volume_number - b.volume_number);
      const done = (v: (typeof vols)[number]) =>
        v.event?.status === "finished" || (!!v.event?.event_date && v.event.event_date < today && v.event.status !== "active");
      if (!vols.length || vols.every(done)) return null;
      const nextIdx = vols.findIndex((v) => !done(v));
      return {
        slug: l.slug,
        name: l.name,
        volumes: vols.map((v, i) => ({
          label: v.is_final ? "Final" : `Vol. ${v.volume_number}`,
          date: v.event?.event_date ?? (v.approx_date || null),
          state: done(v) ? "done" : i === nextIdx ? "next" : "upcoming",
        })),
      } satisfies AgendaLeague;
    })
    .filter((l): l is AgendaLeague => l !== null);
}

export async function getAgenda(startDate: string, today: string): Promise<AgendaData> {
  const db = await createClient();
  const end = addDays(startDate, AGENDA_DAYS - 1);
  const days = Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(startDate, i));

  const [
    { data: events },
    { data: venues },
    { data: courts },
    { data: liveMatches },
    { data: classes },
    { data: schedules },
    { data: coaches },
    leagues,
  ] = await Promise.all([
    db.from("events").select("*").eq("published", true).gte("event_date", startDate).order("event_date", { ascending: true }),
    db.from("venues").select("id, name"),
    db.from("courts").select("id, name"),
    db.from("matches").select("event_id, is_live").eq("is_live", true),
    db.from("classes").select("id, slug, title, category, suitable_pins, capacity, price, total_sessions, published").eq("published", true),
    db.from("class_schedules").select("*").in("status", ["active", "full"]),
    db.from("coaches").select("id, name"),
    loadLeagues(db, { publishedOnly: true }),
  ]);

  const venueName = nameMap(venues as Named[] | null);
  const courtName = nameMap(courts as Named[] | null);
  const coachName = nameMap(coaches as Named[] | null);
  const liveIds = new Set(((liveMatches ?? []) as { event_id: string | null }[]).map((m) => m.event_id).filter(Boolean));
  const leagueById = new Map(leagues.map((l) => [l.id, l]));

  const allEvents = (events ?? []) as EventRow[];
  const windowEvents = allEvents.filter(
    (e): e is EventRow & { event_date: string } => !!e.event_date && e.event_date <= end,
  );

  // Registration counts for the events in the window only.
  const eventIds = windowEvents.map((e) => e.id);
  const genIds = windowEvents.map((e) => e.gen_event_id).filter(Boolean);
  const [{ data: teams }, { data: participants }] = await Promise.all([
    eventIds.length ? db.from("comp_teams").select("id, event_id").in("event_id", eventIds) : Promise.resolve({ data: [] }),
    genIds.length
      ? db.from("gen_participants").select("id, event_id").eq("active", true).in("event_id", genIds)
      : Promise.resolve({ data: [] }),
  ]);
  const count = (rows: Record<string, unknown>[] | null | undefined, key: string) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) {
      const k = String(r[key]);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  const teamCount = count(teams, "event_id");
  const partCount = count(participants, "event_id");

  const placeOf = (venueId: string | null, courtIds: string[] | null | undefined) => {
    const v = venueId ? venueName.get(venueId) : null;
    const cs = [...new Set((courtIds ?? []).map((id) => courtName.get(id)).filter(Boolean) as string[])].map(courtLabel);
    return [v, cs.join(", ")].filter(Boolean).join(" · ");
  };

  const items: AgendaItem[] = [];

  for (const e of windowEvents) {
    const league = e.league_id ? leagueById.get(e.league_id) : undefined;
    const isComp = e.type === "kompetisi";
    const capacity = isComp ? e.num_teams || 0 : e.quota || (e.court_ids?.length ? e.court_ids.length * 4 : 0);
    const current = isComp ? teamCount.get(e.id) ?? 0 : e.gen_event_id ? partCount.get(e.gen_event_id) ?? 0 : 0;
    const status: AgendaStatus =
      e.status === "finished" ? "finished" : liveIds.has(e.id) || e.status === "active" ? "live" : fillStatus(current, capacity);
    const start = hhmm(e.start_time);
    const volume = league?.volumes.find((v) => v.event_id === e.id);
    const volumeLabel = volume?.is_final ? "Final" : `Vol. ${e.volume_number ?? volume?.volume_number ?? ""}`.trim();
    const formatLabel = e.mabar_format ? MABAR_FORMAT_LABEL[e.mabar_format as GenFormat] ?? "" : "";

    items.push({
      key: `event-${e.id}`,
      kind: league ? "liga" : isComp ? "kompetisi" : "mabar",
      date: e.event_date,
      start,
      end: start ? addHoursHHMM(start, eventDurationHours(e)) : null,
      title: league ? `${league.name} · ${volumeLabel}` : e.title,
      place: placeOf(e.venue_id, e.court_ids),
      info: isComp ? (capacity ? `${capacity} tim` : "") : formatLabel,
      status,
      fill: capacity > 0 ? { current, capacity, unit: isComp ? "tim" : "pemain" } : null,
      note: league ? `Bagian dari liga ${league.name} (${league.volumes.length} volume).` : null,
      price: eventPrice(e),
      href: `/jadwal/${e.slug || e.id}`,
    });
  }

  // Class sessions: one row per session date in the window.
  const classById = new Map(((classes ?? []) as ClassRow[]).map((c) => [c.id, c]));
  const scheduleRows = ((schedules ?? []) as ScheduleRow[]).filter((s) => classById.has(s.class_id));
  const scheduleIds = scheduleRows.map((s) => s.id);
  const { data: classParts } = scheduleIds.length
    ? await db.from("class_participants").select("schedule_id, payment_status").in("schedule_id", scheduleIds).in("payment_status", ["paid", "pending"])
    : { data: [] };
  const seatsTaken = count(classParts, "schedule_id");

  const classOpenings: AgendaClassOpening[] = [];
  let nextClassDate: string | null = null;

  for (const s of scheduleRows) {
    const c = classById.get(s.class_id);
    if (!c) continue;
    const dates: string[] = [...(s.session_dates ?? [])].sort();
    if (!dates.length) continue;
    const capacity = s.custom_capacity || c.capacity || 0;
    const taken = seatsTaken.get(s.id) ?? 0;
    const full = s.status === "full" || (capacity > 0 && taken >= capacity);
    const notStarted = dates[0] >= today;
    const coach = (s.coach_id && coachName.get(s.coach_id)) || null;
    const pins: string[] = c.suitable_pins ?? [];
    const category = CATEGORY_LABELS[c.category] ?? c.category;

    if (notStarted && !full) {
      classOpenings.push({
        slug: c.slug,
        title: c.title,
        category,
        pins,
        startDate: dates[0],
        sessions: dates.length,
        coachName: coach,
        seatsLeft: Math.max(0, capacity - taken),
      });
    }

    for (const [i, date] of dates.entries()) {
      if (date > end) {
        if (!nextClassDate || date < nextClassDate) nextClassDate = date;
        continue;
      }
      if (date < startDate) continue;
      const start = hhmm(s.start_time);
      const end_ = hhmm(s.end_time);
      const seatsLeft = Math.max(0, capacity - taken);
      const pinText = pins.length ? ` · Pin ${pins.join(", ")}` : "";
      items.push({
        key: `class-${s.id}-${date}`,
        kind: "kelas",
        date,
        start: start ?? (s.time_range ? s.time_range.split(/[–-]/)[0].replace(".", ":").trim() : null),
        end: end_,
        title: c.title,
        place: placeOf(s.venue_id, s.court_ids),
        info: [category, coach ? `Coach ${coach}` : ""].filter(Boolean).join(" · "),
        status: full ? "full" : notStarted ? "new" : "running",
        fill: null,
        note:
          `Sesi ${i + 1} dari ${dates.length}${pinText}.` +
          (full ? " Kelas penuh." : notStarted ? ` Sisa ${seatsLeft} kursi.` : " Pendaftaran batch ini sudah tutup."),
        price: notStarted && !full && c.price ? formatRupiah(c.price) : "",
        href: `/kelas/${c.slug}`,
      });
    }
  }

  items.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? "99").localeCompare(b.start ?? "99"));
  classOpenings.sort((a, b) => a.startDate.localeCompare(b.startDate));

  const nextEventDate = allEvents.find((e) => e.event_date && e.event_date > end)?.event_date ?? null;
  const nextDate = [nextEventDate, nextClassDate].filter(Boolean).sort()[0] ?? null;

  return {
    start: startDate,
    today,
    days,
    items,
    nextDate,
    leagues: runningLeagues(leagues, today),
    classOpenings: classOpenings.slice(0, 3),
  };
}
