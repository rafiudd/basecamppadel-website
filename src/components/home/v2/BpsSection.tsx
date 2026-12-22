import Link from "next/link";
import { BPS } from "@/content/bps2027";
import { bpsSeasonActive, editionByKey, openEdition, quotaKey, rupiahShort, totalPrizeMoney, type BpsQuotaCounts } from "@/lib/bps";
import { Countdown } from "@/components/bps/Interactive";

/**
 * Homepage promo for Basecamp Padel Series 2027: what it is, when, the prize money, live quota of the
 * edition taking sign-ups, and the sponsor door. All figures come from src/content/bps2027.ts.
 * Renders nothing once the season is over.
 */
export function BpsSection({ counts }: { counts: BpsQuotaCounts }) {
  if (!bpsSeasonActive()) return null;
  const open = openEdition(counts);
  const next = open ?? editionByKey("e1")!;
  return (
    <section aria-label={BPS.name} className="max-w-[1280px] mx-auto w-full box-border px-6 md:px-10 py-12 md:py-16">
      <div className="relative overflow-hidden rounded-[28px] bg-indigo text-snow">
        {/* Court lines + ball, decorative */}
        <svg viewBox="0 0 340 460" className="pointer-events-none absolute -right-24 -top-10 h-[420px] w-[310px] opacity-40 md:right-6 md:top-6 md:opacity-60" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="336" height="456" rx="10" stroke="#3A3394" strokeWidth="4" />
          <line x1="2" y1="230" x2="338" y2="230" stroke="#FF5A3C" strokeOpacity="0.5" strokeWidth="5" />
          <line x1="2" y1="80" x2="338" y2="80" stroke="#3A3394" strokeWidth="4" />
          <line x1="2" y1="380" x2="338" y2="380" stroke="#3A3394" strokeWidth="4" />
          <line x1="170" y1="80" x2="170" y2="380" stroke="#3A3394" strokeWidth="4" />
        </svg>
        <div className="pointer-events-none absolute -left-32 -bottom-32 h-80 w-80 rounded-full bg-coral/25 blur-[100px]" aria-hidden="true" />

        <div className="relative grid gap-8 p-6 md:grid-cols-[1.25fr_1fr] md:p-10">
          <div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-coral px-3 py-1 text-2xs font-bold uppercase tracking-tag text-white">Turnamen series</span>
              <span className="rounded-full border-2 border-yellow px-3 py-[2px] text-2xs font-bold uppercase tracking-tag text-yellow">Beginner – Upper Beginner</span>
            </div>
            <h2 className="m-0 mt-4 font-display text-[36px] font-bold leading-[0.98] tracking-[-0.02em] md:text-[52px]">
              Basecamp Padel <span className="text-yellow">Series</span> 2027
            </h2>
            <p className="m-0 mt-3 max-w-[520px] text-snow/75">
              Series pertama untuk pemula di Purwokerto. 3 edisi Jan–Mar 2027 di {BPS.venue.name}, poin tiap edisi dijumlah jadi Juara Series.
            </p>

            <dl className="m-0 mt-6 grid max-w-[520px] grid-cols-3 divide-x divide-white/15 rounded-2xl border border-white/15 bg-white/[0.06] py-3">
              <div className="px-3 md:px-4">
                <dt className="text-3xs font-bold uppercase tracking-tag text-snow/60">Hadiah</dt>
                <dd className="m-0 whitespace-nowrap font-display text-xl font-bold text-yellow sm:text-2xl md:text-3xl">{rupiahShort(totalPrizeMoney())}</dd>
              </div>
              <div className="px-3 md:px-4">
                <dt className="text-3xs font-bold uppercase tracking-tag text-snow/60">Biaya</dt>
                <dd className="m-0 font-display text-lg font-bold md:text-xl">{rupiahShort(BPS.fee.perPerson)}</dd>
                <dd className="m-0 text-2xs text-snow/60">/orang + jersey</dd>
                <dd className="m-0 text-2xs font-semibold text-yellow">Member {rupiahShort(BPS.fee.memberPerPerson)}</dd>
              </div>
              <div className="px-3 md:px-4">
                <dt className="text-3xs font-bold uppercase tracking-tag text-snow/60">{next.label}</dt>
                <dd className="m-0 font-display text-lg font-bold md:text-xl">{next.dateLabel.replace(/^[^,]+,\s*/, "").replace(/\s\d{4}$/, "")}</dd>
                <dd className="m-0 text-2xs text-snow/60">{next.dateLabel.split(",")[0]}</dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                href={open ? `${BPS.path}#daftar` : BPS.path}
                className="rounded-full bg-coral px-6 py-3.5 font-display text-base font-bold text-white no-underline shadow-[0_10px_30px_-10px_rgba(255,90,60,0.8)] transition-transform hover:scale-[1.03]"
              >
                {open ? `Daftar ${open.label}` : "Lihat jadwal"}
              </Link>
              <Link href={BPS.path} className="rounded-full border border-white/25 px-6 py-3.5 font-display text-base font-bold text-snow no-underline hover:bg-white/10">
                Lihat detail
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-end gap-4">
            {open && (
              <div className="rounded-2xl bg-white/[0.07] p-4 backdrop-blur-sm">
                <div className="text-2xs font-bold uppercase tracking-caps text-snow/60">Slot {open.label} terisi</div>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  {BPS.categories.map((c) => {
                    const n = counts[quotaKey(open.key, c.key)] ?? 0;
                    const full = n >= open.quota;
                    return (
                      <div key={c.key}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-semibold">{c.short}</span>
                          <span className={`font-display font-bold ${full ? "text-coral" : ""}`}>{full ? "Penuh" : `${n}/${open.quota}`}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full bg-coral" style={{ width: `${Math.min(100, (n / open.quota) * 100)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div>
              <div className="mb-2 text-2xs font-bold uppercase tracking-caps text-snow/55">Menuju {next.label}</div>
              <Countdown to={BPS.hero.countdownTo} />
            </div>
            <Link href={`${BPS.path}#sponsor`} className="flex items-center justify-between gap-3 rounded-2xl border border-yellow/40 px-4 py-3 text-snow no-underline hover:bg-yellow/10">
              <span>
                <span className="block text-sm font-bold text-yellow">Open sponsor</span>
                <span className="block text-caption text-snow/65">Logo kamu di jersey, livestream & venue</span>
              </span>
              <span className="font-bold text-yellow">→</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
