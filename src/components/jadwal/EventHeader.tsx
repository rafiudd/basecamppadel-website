import Link from "next/link";
import type { EventItem } from "@/lib/events";

const badge = "inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-xs font-semibold";

const STATUS: Record<EventItem["status"], { label: string; className: string }> = {
  live: { label: "Berlangsung", className: "bg-coral/22 text-[#ff8a73]" },
  open: { label: "Pendaftaran dibuka", className: "bg-[#2f9e5c]/25 text-[#8fe3b2]" },
  finished: { label: "Selesai", className: "bg-snow/12 text-snow" },
};

/** The indigo band on /jadwal/[id]: breadcrumb, badges, title and one meta line. The folder tabs sit right under it. */
export function EventHeader({ event }: { event: EventItem }) {
  const status = STATUS[event.status];
  const meta = [event.dateFormatted, event.time, event.venueFormatted, event.subtitle].filter(Boolean);

  return (
    <section className="bg-indigo px-6 md:px-12 pt-7 md:pt-9 pb-3 md:pb-5 text-snow">
      <div className="w-full max-w-[1440px] mx-auto flex flex-col">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0 text-caption text-[#B9B5D6]">
          <Link href="/agenda" className="text-inherit no-underline hover:text-volt transition-colors">
            Jadwal
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/jadwal" className="text-inherit no-underline hover:text-volt transition-colors">
            Event
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="text-snow font-semibold truncate">
            {event.title}
          </span>
        </nav>

        <div className="flex gap-2 flex-wrap items-center mt-3.5">
          {event.type === "kompetisi" ? (
            <span className={`${badge} bg-coral text-ink`}>Kompetisi</span>
          ) : (
            <span className={`${badge} bg-volt text-ink`}>Mabar</span>
          )}
          {event.league_name && event.league_slug && (
            <Link
              href={`/liga/${event.league_slug}`}
              className={`${badge} border border-snow/30 text-snow no-underline hover:border-volt hover:text-volt transition-colors`}
            >
              Liga · {event.league_name}
            </Link>
          )}
          <span className={`${badge} ${status.className}`}>
            {event.status === "live" && <span className="w-1.5 h-1.5 rounded-full bg-coral animate-livepulse" />}
            {status.label}
          </span>
        </div>

        <h1 className="mt-2.5 mb-1.5 font-display font-bold text-3xl sm:text-[44px] leading-[1.1] tracking-[-0.02em] text-snow">
          {event.title}
        </h1>

        <p className="m-0 text-sm md:text-[15px] leading-prose text-[#B9B5D6]">{meta.join(" · ")}</p>
      </div>
    </section>
  );
}
