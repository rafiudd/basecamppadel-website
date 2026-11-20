import Link from "next/link";
import { DAYS, formatDateShortIndo } from "@/lib/format";
import { MONTHS_LONG, daysUntil, monthGrid, monthKey, monthTitle, shiftMonth, type YearMonth } from "@/lib/calendar";
import { CheckIcon } from "@/components/ui/icons";
import type { EventStatus, EventType } from "@/lib/database.types";

/** Persiapan readiness of an upcoming event (see prepStatus). */
export type CalendarPrep = { readyCount: number; total: number; issues: string[] };

/** Days ahead at which an unready event is flagged (the H-2 reminder rule). */
const URGENT_DAYS = 2;

export type CalendarEvent = {
  id: string;
  type: EventType;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** "07.00", or null when the event has no start time */
  time: string | null;
  venue: string | null;
  status: EventStatus;
  isLeague: boolean;
  /** null for events that are past or finished: readiness no longer matters there */
  prep: CalendarPrep | null;
};

const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

const TYPE_TONE: Record<EventType, { label: string; swatch: string; chip: string; meta: string }> = {
  mabar: { label: "Mabar", swatch: "bg-volt", chip: "bg-volt/12 hover:bg-volt/20", meta: "text-volt" },
  kompetisi: { label: "Kompetisi", swatch: "bg-coral", chip: "bg-coral/14 hover:bg-coral/22", meta: "text-coral-soft" },
};

const navBtn = "btn min-h-11 no-underline text-snow";

/**
 * Month view of events: toolbar (month nav + legend), the "Perlu disiapkan" panel, then a 7-column
 * grid from md up or an agenda list grouped by day on phones. URLs come from the page so filters stay
 * owned there.
 */
export function EventCalendar({
  month,
  today,
  events,
  undatedCount,
  monthHref,
  listHref,
}: {
  month: YearMonth;
  /** YYYY-MM-DD, WIB */
  today: string;
  /** Events dated inside `monthGrid(month)` */
  events: CalendarEvent[];
  /** Events in the current filter that have no date and so cannot be placed */
  undatedCount: number;
  /** URL of the calendar at another month; no argument = the current month */
  monthHref: (month?: YearMonth) => string;
  /** URL of the list view with the same filter */
  listHref: string;
}) {
  const days = monthGrid(month);
  const prefix = monthKey(month);
  const byDay = Map.groupBy(events, (e) => e.date);
  const agendaDays = days.filter((d) => d.startsWith(prefix) && byDay.has(d));
  const unready = events.filter((e) => e.prep && e.prep.readyCount < e.prep.total);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={monthHref(shiftMonth(month, -1))} aria-label="Bulan sebelumnya" className={`${navBtn} min-w-11 px-0 text-lg`}>‹</Link>
          <h2 className="m-0 min-w-44 text-center font-display text-lg font-bold">{monthTitle(month)}</h2>
          <Link href={monthHref(shiftMonth(month, 1))} aria-label="Bulan berikutnya" className={`${navBtn} min-w-11 px-0 text-lg`}>›</Link>
          {prefix !== today.slice(0, 7) && (
            <Link href={monthHref()} className={`${navBtn} px-4 text-sm whitespace-nowrap`}>Bulan ini</Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-caption text-snow/80">
          {Object.values(TYPE_TONE).map((t) => (
            <span key={t.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={`w-3 h-3 rounded-sm ${t.swatch}`} />
              {t.label}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 text-win-soft">
            <CheckIcon size={13} />
            Persiapan siap
          </span>
          <span className="inline-flex items-center gap-1.5">
            <NotReadyMark />
            Belum siap
          </span>
        </div>
      </div>

      <div className="flex flex-col xl:flex-row gap-5 items-stretch xl:items-start">
        <div className="flex-1 min-w-0 flex flex-col gap-4 order-last xl:order-first">
          <div className="hidden md:grid grid-cols-7 gap-1.5">
            {WEEKDAYS.map((w) => (
              <div key={w} className="px-2 pb-1 text-xs font-semibold uppercase tracking-table text-snow/65">{w}</div>
            ))}
            {days.map((d) => {
              const inMonth = d.startsWith(prefix);
              const isToday = d === today;
              return (
                <div key={d} className={`min-h-30 p-2 rounded-tile flex flex-col gap-1.5 ${inMonth ? "bg-ink-3" : "bg-ink-3/40"}`}>
                  <span
                    aria-current={isToday ? "date" : undefined}
                    className={`inline-flex w-7 h-7 rounded-full items-center justify-center text-caption font-bold ${
                      isToday ? "bg-volt text-ink" : inMonth ? "text-snow" : "text-snow/35"
                    }`}
                  >
                    {Number(d.slice(8))}
                  </span>
                  {byDay.get(d)?.map((e) => <EventChip key={e.id} e={e} past={d < today} />)}
                </div>
              );
            })}
          </div>

          <div className="md:hidden flex flex-col gap-4">
            {agendaDays.length === 0 && <p className="text-sm text-snow/50 m-0">Belum ada event di bulan ini.</p>}
            {agendaDays.map((d) => {
              const isToday = d === today;
              return (
                <section key={d} className="flex flex-col gap-1.5">
                  <h3 className={`m-0 text-xs font-semibold uppercase tracking-table ${isToday ? "text-volt" : "text-snow/65"}`}>
                    {agendaDayLabel(d, month)}
                    {isToday && " · Hari ini"}
                  </h3>
                  {byDay.get(d)!.map((e) => <EventChip key={e.id} e={e} past={d < today} large />)}
                </section>
              );
            })}
          </div>
        </div>
        <PrepPanel events={unready} today={today} />
      </div>

      {undatedCount > 0 && (
        <p className="m-0 text-caption text-snow/65">
          {undatedCount} event belum punya tanggal, jadi tidak tampil di kalender.{" "}
          <Link href={listHref} className="text-volt">Lihat di Daftar</Link>
        </p>
      )}
    </>
  );
}

/** Upcoming events whose Persiapan isn't complete, soonest first, each linking to its Persiapan tab. */
function PrepPanel({ events, today }: { events: CalendarEvent[]; today: string }) {
  return (
    <aside aria-label="Perlu disiapkan" className="xl:w-80 flex-none bg-ink-2 rounded-card p-4 flex flex-col gap-3">
      <h3 className="m-0 font-display font-bold text-base flex items-center gap-2">
        Perlu disiapkan
        {events.length > 0 && <span className="rounded-full bg-snow/10 px-2 py-0.5 text-xs font-bold">{events.length}</span>}
      </h3>
      {events.length === 0 ? (
        <p className="m-0 text-caption text-snow/65">Event mendatang di bulan ini sudah siap semua.</p>
      ) : (
        <ul className="list-none m-0 p-0 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
          {events.map((e) => {
            const days = daysUntil(today, e.date);
            const urgent = days <= URGENT_DAYS;
            return (
              <li key={e.id}>
                <Link
                  href={`/admin/events/${e.id}?view=persiapan`}
                  className={`no-underline text-snow rounded-tile p-3 flex flex-col gap-1 bg-ink-3 hover:bg-snow/8 transition-colors ${
                    urgent ? "ring-1 ring-inset ring-coral/60" : ""
                  }`}
                >
                  <span className="flex items-center justify-between gap-2 text-xs text-snow/65">
                    <span>
                      {formatDateShortIndo(e.date)}
                      {e.time && ` · ${e.time}`}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 font-bold ${urgent ? "bg-coral/18 text-coral-soft" : "bg-snow/8 text-snow/75"}`}>
                      {days === 0 ? "Hari ini" : `H-${days}`}
                    </span>
                  </span>
                  <span className="font-semibold text-sm leading-tight">{e.title}</span>
                  <span className="text-caption text-snow/70 leading-snug">
                    {e.prep!.readyCount}/{e.prep!.total} siap · {e.prep!.issues.join(", ")}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}

/** Hollow ring: "not ready" is told by shape, so it doesn't clash with the type colours. */
function NotReadyMark() {
  return <span aria-hidden="true" className="inline-block w-2.5 h-2.5 rounded-full border-2 border-current flex-none" />;
}

/** "2026-11-18" -> "Rabu, 18 November" */
function agendaDayLabel(isoDate: string, month: YearMonth) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return `${DAYS[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS_LONG[month.m - 1]}`;
}

function EventChip({ e, past, large }: { e: CalendarEvent; past: boolean; large?: boolean }) {
  const tone = TYPE_TONE[e.type];
  const meta = [e.time, e.isLeague && "Liga", e.status === "active" && "● Berjalan"].filter(Boolean).join(" · ");
  return (
    <Link
      href={`/admin/events/${e.id}`}
      className={`no-underline text-snow rounded-lg flex flex-col gap-0.5 transition-colors ${tone.chip} ${past ? "opacity-55" : ""} ${
        large ? "px-3.5 py-3 min-h-11" : "px-2 py-1.5"
      }`}
    >
      {meta && <span className={`text-[11px] font-bold ${tone.meta}`}>{meta}</span>}
      <span className={`font-semibold leading-tight ${large ? "text-sm" : "text-xs"}`}>{e.title}</span>
      {e.venue && <span className={`text-snow/65 leading-tight ${large ? "text-caption" : "text-[11px]"}`}>{e.venue}</span>}
      {e.prep && <PrepTag prep={e.prep} large={large} />}
    </Link>
  );
}

function PrepTag({ prep, large }: { prep: CalendarPrep; large?: boolean }) {
  const ready = prep.readyCount === prep.total;
  return (
    <span className={`inline-flex items-center gap-1 font-bold ${large ? "text-xs" : "text-[11px]"} ${ready ? "text-win-soft" : "text-snow/80"}`}>
      {ready ? <CheckIcon size={12} /> : <NotReadyMark />}
      {ready ? "Siap" : `${prep.readyCount}/${prep.total} siap`}
    </span>
  );
}
