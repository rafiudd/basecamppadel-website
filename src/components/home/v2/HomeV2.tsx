import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { AGENDA_KIND, AGENDA_STATUS, agendaCta, agendaPillClass } from "@/components/agenda/agendaStyles";
import { getAgenda, type AgendaItem } from "@/lib/agenda";
import { todayWib } from "@/lib/calendar";
import { initials, parseDateParts } from "@/lib/format";
import { getLiveMatches, getTopPlayers, type RankedPlayer } from "@/lib/queries";
import { getPublicCoaches, type CoachSummary } from "@/lib/server/coaches";
import { HeroAI } from "./HeroAI";
import { BpsSection } from "./BpsSection";
import { getQuotaCounts } from "@/lib/server/bps";
import { HSlider } from "./HSlider";
import { LiveStrip } from "./LiveStrip";
import { AboutBasecamp, Capabilities, CtaBand, HowItWorks } from "./StaticSections";

/**
 * Homepage V2 — Basecamp AI as the front door (stakeholder request). Marketing copy is static;
 * every list (live match, this week's schedule, coaches, leaderboard) is read from the database
 * and its section disappears when there is nothing to show.
 */
export async function HomeV2() {
  const today = todayWib();
  const [live, agenda, coaches, topMen] = await Promise.all([
    getLiveMatches(),
    getAgenda(today, today),
    getPublicCoaches(),
    getTopPlayers("M", 5),
  ]);
  // Quota for the BPS promo; a database hiccup just shows 0 instead of breaking the homepage.
  const bpsCounts = await getQuotaCounts().catch(() => ({}));
  const thisWeek = agenda.items.filter((it) => it.status !== "finished").slice(0, 3);

  return (
    <PublicShell>
      <HeroAI />
      <BpsSection counts={bpsCounts} />
      <Capabilities />
      <LiveStrip initial={live} />

      <div className="max-w-[1280px] mx-auto w-full box-border px-6 md:px-10 py-14 md:py-16 flex flex-col gap-16 md:gap-[72px]">
        <AboutBasecamp />
        {coaches.length > 0 && <CoachGrid coaches={coaches.slice(0, 6)} />}
        <HowItWorks />
        <ThisWeek items={thisWeek} />
        {topMen.length > 0 && <TopPlayers players={topMen} />}
      </div>

      <CtaBand />
    </PublicShell>
  );
}

function SectionHead({ eyebrow, title, sub, href, linkLabel }: { eyebrow?: string; title: string; sub?: string; href: string; linkLabel: string }) {
  return (
    <div className="flex flex-wrap justify-between items-end gap-4">
      <div>
        {eyebrow && <div className="text-xs font-bold tracking-[0.14em] text-[#C2381E]">{eyebrow}</div>}
        <h2 className={`m-0 font-display font-bold text-[30px] md:text-[40px] tracking-[-0.02em] ${eyebrow ? "mt-2.5" : ""}`}>{title}</h2>
        {sub && <p className="m-0 mt-2 text-ink/65">{sub}</p>}
      </div>
      <Link href={href} className="font-semibold">
        {linkLabel}
      </Link>
    </div>
  );
}

function CoachGrid({ coaches }: { coaches: CoachSummary[] }) {
  return (
    <section aria-label="Coach" className="flex flex-col gap-[22px]">
      <SectionHead
        eyebrow="COACH"
        title="Kenalan sama coach kamu"
        sub="Dari kelas dasar sampai persiapan turnamen. Sekarang dibantu data dari Basecamp AI."
        href="/coach"
        linkLabel="Semua coach →"
      />
      {coaches.length >= 3 ? (
        <HSlider label="Daftar coach">
          {coaches.map((c) => (
            <CoachCard key={c.slug} coach={c} className="shrink-0 snap-start w-[44%] sm:w-[30%] lg:w-[18%]" />
          ))}
        </HSlider>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {coaches.map((c) => (
            <CoachCard key={c.slug} coach={c} />
          ))}
        </div>
      )}
    </section>
  );
}

function CoachCard({ coach: c, className = "" }: { coach: CoachSummary; className?: string }) {
  return (
    <Link href={`/coach/${c.slug}`} className={`group rounded-[20px] overflow-hidden bg-indigo text-snow no-underline flex flex-col ${className}`}>
      <span className="relative aspect-[4/5] bg-[#2C2670] flex items-center justify-center overflow-hidden">
        <span className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-coral/85 transition-transform duration-300 group-hover:scale-110" />
        {c.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- storage URL
          <img src={c.photoUrl} alt="" className="relative w-full h-full object-cover" />
        ) : (
          <span className="relative w-[72px] h-[72px] rounded-full bg-ink/55 border-2 border-snow flex items-center justify-center font-display font-bold text-[22px]">
            {initials(c.name)}
          </span>
        )}
      </span>
      <span className="px-4 py-3.5 flex flex-col gap-1">
        <span className="font-display font-bold text-lg group-hover:text-volt transition-colors">Coach {c.name}</span>
        <span className="text-caption text-snow/70">
          {c.classCount > 0 ? `${c.classCount} kelas` : c.venueName ?? c.position ?? ""}
        </span>
      </span>
    </Link>
  );
}

function ThisWeekCard({ item }: { item: AgendaItem }) {
  const d = parseDateParts(item.date);
  const action = agendaCta(item);
  return (
    <Link href={item.href} className="rounded-[20px] bg-indigo text-snow p-5 flex flex-col gap-3.5 no-underline group">
      <div className="flex gap-3 items-center">
        <span className="w-[52px] flex-none py-1.5 rounded-xl bg-[#2C2670] text-center text-2xs font-semibold leading-tight">
          {d.day}
          <br />
          <b className="font-display text-[22px] leading-none">{d.date}</b>
          <br />
          {d.month}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap gap-1.5">
            <span className={`${agendaPillClass} ${AGENDA_KIND[item.kind].pill}`}>{AGENDA_KIND[item.kind].label}</span>
            <span className={`${agendaPillClass} ${AGENDA_STATUS[item.status].className}`}>{AGENDA_STATUS[item.status].label}</span>
          </div>
          <div className="mt-1.5 font-display font-bold text-card leading-heading group-hover:text-volt transition-colors">{item.title}</div>
        </div>
      </div>
      <div className="text-caption text-snow/70">
        {[item.place, item.start ? `${item.start}${item.end ? `–${item.end}` : ""}` : "", item.info].filter(Boolean).join(" · ")}
      </div>
      <span
        className={`mt-auto h-11 rounded-full font-bold flex items-center justify-center ${
          action.primary ? "bg-coral text-ink" : "border border-snow/30 text-snow"
        }`}
      >
        {action.label}
      </span>
    </Link>
  );
}

function ThisWeek({ items }: { items: AgendaItem[] }) {
  return (
    <section aria-label="Main minggu ini" className="flex flex-col gap-5">
      <SectionHead title="Main minggu ini" href="/agenda" linkLabel="Semua jadwal →" />
      {items.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4">
          {items.map((it) => (
            <ThisWeekCard key={it.key} item={it} />
          ))}
        </div>
      ) : (
        <div className="px-5 py-4 rounded-[20px] border border-dashed border-ink/10 text-ink/45">
          Belum ada jadwal di 7 hari ke depan.{" "}
          <Link href="/agenda" className="text-ink/70 font-semibold">
            Cek agenda →
          </Link>
        </div>
      )}
    </section>
  );
}

const MEDAL = ["#FFD43B", "#DCDDE3", "#E9C9A4"];

function TopPlayers({ players }: { players: RankedPlayer[] }) {
  const podium = players.slice(0, 3);
  // Visual order 2 · 1 · 3, the winner tallest.
  const ordered = [podium[1], podium[0], podium[2]].filter(Boolean);
  const heights: Record<number, string> = { 1: "h-[190px]", 2: "h-[150px]", 3: "h-[130px]" };
  const rest = players.slice(3);
  const meta = (p: RankedPlayer) => [p.level, p.region].filter(Boolean).join(" · ");

  return (
    <section aria-label="Leaderboard" className="rounded-3xl bg-indigo text-snow p-6 flex flex-col gap-[18px]">
      <div className="flex flex-wrap justify-between items-baseline gap-3">
        <div>
          <div className="text-xs font-bold tracking-[0.12em] text-volt">LEADERBOARD · MEN</div>
          <h2 className="m-0 mt-1.5 font-display font-bold text-[26px]">Top pemain Basecamp</h2>
        </div>
        <Link href="/leaderboard" className="text-sm font-semibold text-volt no-underline hover:underline">
          Lihat semua →
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-3 items-end">
        {ordered.map((p) => (
          <Link key={p.id} href={`/leaderboard/${p.id}`} className="flex flex-col gap-2.5 no-underline text-snow group">
            <span
              className={`relative ${heights[p.rank] ?? "h-[130px]"} rounded-2xl bg-[#2C2670] border-2 flex items-center justify-center`}
              style={{ borderColor: MEDAL[p.rank - 1] }}
            >
              <PlayerAvatar src={p.photo_url} name={p.name} gender="men" size="lg" />
              <span
                className="absolute left-1/2 -bottom-3.5 -translate-x-1/2 w-[30px] h-[30px] rounded-full flex items-center justify-center font-display font-bold text-sm text-ink"
                style={{ background: MEDAL[p.rank - 1] }}
              >
                {p.rank}
              </span>
            </span>
            <span className="mt-2 flex flex-col items-center text-center min-w-0">
              <span className="font-bold text-input max-w-full truncate group-hover:text-volt transition-colors">{p.name}</span>
              <span className="text-xs text-snow/70 max-w-full truncate">{meta(p)}</span>
              <span className="mt-1 font-display font-bold text-volt">{p.points} poin</span>
            </span>
          </Link>
        ))}
      </div>

      {rest.length > 0 && (
        <div className="flex flex-col border-t border-snow/15">
          {rest.map((p) => (
            <Link
              key={p.id}
              href={`/leaderboard/${p.id}`}
              className="flex items-center gap-3 py-3 border-b border-snow/10 no-underline text-snow hover:bg-snow/5 -mx-2 px-2 rounded-lg"
            >
              <span className="w-[22px] font-display font-bold text-snow/70">{p.rank}</span>
              <PlayerAvatar src={p.photo_url} name={p.name} gender="men" size="sm" />
              <span className="flex-1 min-w-0">
                <span className="block font-semibold truncate">{p.name}</span>
                <span className="block text-xs text-snow/70 truncate">{meta(p)}</span>
              </span>
              <span className="font-bold whitespace-nowrap">{p.points} poin</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
