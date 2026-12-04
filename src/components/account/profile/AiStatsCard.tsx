import Link from "next/link";
import { formatDayMonth } from "@/lib/format";
import { ratingChipClass, type AiCourtArea, type AiPlayerStats } from "@/lib/basecampAi";

const card = "rounded-[20px] bg-white border border-ink/8 p-5 md:p-6 flex flex-col gap-5 text-ink";
const subTitle = "m-0 text-input font-bold";

function Header({ matchCount }: { matchCount?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <h2 className="m-0 font-display font-bold text-[22px]">Statistik AI</h2>
      <span className="px-2 py-0.5 rounded-full bg-coral text-ink text-3xs font-bold">BARU</span>
      {matchCount !== undefined && <span className="ml-auto text-caption text-ink/65">Dari {matchCount} match yang terekam</span>}
    </div>
  );
}

/** Optional link wrapper: a match or clip page may not exist yet. */
function MaybeLink({ href, className, children }: { href?: string; className: string; children: React.ReactNode }) {
  return href ? (
    <Link href={href} className={`${className} no-underline hover:border-ink/30 transition-colors`}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

function CourtHeatmap({ area }: { area: AiCourtArea }) {
  return (
    <div className="flex gap-4 items-center">
      <div aria-hidden className="relative w-[120px] h-[200px] flex-none rounded-lg bg-[#2D5BD7] border-[3px] border-ink overflow-hidden">
        {area.spots.map((s, i) => {
          const size = 48 + s.weight * 40;
          return (
            <span
              key={i}
              className="absolute rounded-full"
              style={{
                left: `${s.x}%`,
                top: `${s.y}%`,
                width: size,
                height: size,
                margin: -size / 2,
                background:
                  s.weight >= 0.6
                    ? "radial-gradient(circle, rgba(255,90,60,0.95), rgba(255,212,59,0.6) 40%, rgba(255,212,59,0) 72%)"
                    : "radial-gradient(circle, rgba(255,212,59,0.85), rgba(255,212,59,0) 70%)",
              }}
            />
          );
        })}
        <span className="absolute inset-x-0 top-1/2 h-[3px] -mt-px bg-snow" />
        <span className="absolute inset-x-0 top-[15%] h-0.5 bg-snow/80" />
        <span className="absolute inset-x-0 top-[85%] h-0.5 bg-snow/80" />
        <span className="absolute left-1/2 top-[15%] bottom-[15%] w-0.5 bg-snow/80" />
      </div>
      <ul className="list-none m-0 p-0 flex flex-col gap-2.5 text-sm leading-prose text-ink/80">
        {area.insights.map((it) => (
          <li key={it.text}>
            <b className="text-ink">{it.value}</b> {it.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * "Statistik AI" from the v3 profile design: form strip, shot mix, court heatmap, best clips.
 * `stats` null = nothing recorded yet → an empty state that explains how to get recorded.
 */
export function AiStatsCard({ stats }: { stats: AiPlayerStats | null }) {
  if (!stats || stats.matchCount === 0) {
    return (
      <section aria-label="Statistik AI" className={card}>
        <Header />
        <div className="px-5 py-6 rounded-card border border-dashed border-ink/15 flex flex-col items-start gap-2">
          <div className="font-display font-bold text-lg">Belum ada match yang terekam</div>
          <p className="m-0 text-sm text-ink/65 leading-prose max-w-[520px]">
            Main di court partner Basecamp AI. Setelah match-nya dianalisis, rating, gaya pukulan, area main, dan klip terbaikmu muncul di sini.
          </p>
          <Link href="/agenda" className="mt-1 text-sm font-semibold text-ink">
            Cari jadwal main →
          </Link>
        </div>
      </section>
    );
  }

  const maxShots = Math.max(1, ...stats.shots.map((s) => s.count));

  return (
    <section aria-label="Statistik AI" className={card}>
      <Header matchCount={stats.matchCount} />

      {stats.form.length > 0 && (
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h3 className={subTitle}>Form</h3>
            <span className="text-caption text-ink/65">
              Rating per match, dari yang paling lama.{stats.form.some((f) => f.href) ? " Tap buat buka match-nya." : ""}
            </span>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 mt-2.5">
            {stats.form.slice(-8).map((f) => (
              <MaybeLink
                key={f.matchId}
                href={f.href}
                className="flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl bg-snow border border-[#ECE6DC] text-ink"
              >
                <span className={`inline-flex items-center justify-center min-w-11 h-[30px] px-1.5 rounded-lg font-display font-bold text-sm ${ratingChipClass(f.rating)}`}>
                  {f.rating.toFixed(1)}
                </span>
                <span className="text-3xs md:text-[11px] text-ink/65">{formatDayMonth(f.date)}</span>
              </MaybeLink>
            ))}
          </div>
        </div>
      )}

      {(stats.shots.length > 0 || stats.area) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {stats.shots.length > 0 && (
            <div className="flex flex-col gap-3">
              <h3 className={subTitle}>Gaya pukulan · {stats.shotsOverMatches} match terakhir</h3>
              {stats.shots.map((s) => (
                <div key={s.label}>
                  <div className="flex justify-between text-sm">
                    <span className="text-ink/80">{s.label}</span>
                    <b>{s.count}</b>
                  </div>
                  <div className="h-2 mt-1.5 rounded bg-[#F1ECE3]">
                    <div className="h-2 rounded bg-indigo" style={{ width: `${Math.round((s.count / maxShots) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
          {stats.area && (
            <div className="flex flex-col gap-3">
              <h3 className={subTitle}>Area main favorit</h3>
              <CourtHeatmap area={stats.area} />
            </div>
          )}
        </div>
      )}

      {stats.clips.length > 0 && (
        <div>
          <div className="flex items-center justify-between gap-3">
            <h3 className={subTitle}>Klip terbaik</h3>
            {stats.clipsHref && (
              <Link href={stats.clipsHref} className="text-sm font-semibold">
                Lihat semua {stats.totalClips} klip →
              </Link>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-2.5">
            {stats.clips.slice(0, 3).map((c) => (
              <MaybeLink key={c.id} href={c.href} className="flex flex-col rounded-[14px] overflow-hidden bg-indigo text-snow">
                <span className="relative aspect-video bg-[#1F4A2E] flex items-center justify-center">
                  {c.thumbnailUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- clip thumbnail from the recording backend
                    <img src={c.thumbnailUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
                  )}
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="relative">
                    <path d="M8 5v14l11-7Z" />
                  </svg>
                </span>
                <span className="px-3 py-2.5 text-sm font-semibold">
                  {c.title}
                  <span className="block text-xs font-normal text-[#B9B5D6]">
                    {formatDayMonth(c.date)} · {c.matchLabel}
                  </span>
                </span>
              </MaybeLink>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
