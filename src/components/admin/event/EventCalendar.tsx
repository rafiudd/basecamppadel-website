import Link from "next/link";
import { DAYS } from "@/lib/format";
import { MONTHS_LONG, monthGrid, monthKey, monthTitle, shiftMonth, type YearMonth } from "@/lib/calendar";
import type { EventStatus, EventType } from "@/lib/database.types";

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
};

const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

const TYPE_TONE: Record<EventType, { label: string; swatch: string; chip: string; meta: string }> = {
  mabar: { label: "Mabar", swatch: "bg-volt", chip: "bg-volt/12 hover:bg-volt/20", meta: "text-volt" },
  kompetisi: { label: "Kompetisi", swatch: "bg-coral", chip: "bg-coral/14 hover:bg-coral/22", meta: "text-coral-soft" },
};

const navBtn = "btn min-h-11 no-underline text-snow";

/**
 * Month view of events: toolbar (month nav + legend), then a 7-column grid from md up or an agenda
 * list grouped by day on phones. URLs come from the page so filters stay owned there.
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
        </div>
      </div>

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

      {undatedCount > 0 && (
        <p className="m-0 text-caption text-snow/65">
          {undatedCount} event belum punya tanggal, jadi tidak tampil di kalender.{" "}
          <Link href={listHref} className="text-volt">Lihat di Daftar</Link>
        </p>
      )}
    </>
  );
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
    </Link>
  );
}
