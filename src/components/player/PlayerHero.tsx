import Link from "next/link";
import { initials } from "@/lib/format";

export type HeroChip = { key: string; label: React.ReactNode; /** Pin/level colour dot before the label. */ dot?: string };
export type HeroStat = { label: string; value: React.ReactNode };

/**
 * The player hero from the v3 design (/profil): big rank beside the name, chips, stat tiles, and a
 * 4:5 photo card. Shared by /akun (own profile) and /leaderboard/[id] (public profile).
 * The design's "Rating AI" tile and play-style tag wait for Basecamp AI data (docs/data-gaps-ui.md).
 */
export function PlayerHero({
  top,
  rank,
  rankHref,
  name,
  chips,
  stats,
  photo,
  footer,
}: {
  /** Row above the name: the "Profil saya" pill, or a back link. */
  top?: React.ReactNode;
  /** Leaderboard rank; null when the player isn't ranked (no linked player, or inactive). */
  rank: number | null;
  rankHref?: string;
  name: string;
  chips: HeroChip[];
  stats: HeroStat[];
  photo: {
    src: string | null;
    alt: string;
    /** "contain" for cut-out photos and the silhouette placeholder; "cover" for regular pictures. */
    fit?: "cover" | "contain";
  };
  /** Under the stats: actions such as "Edit profil" / "Keluar". */
  footer?: React.ReactNode;
}) {
  const rankBlock = rank !== null && (
    <span className="flex flex-col items-center flex-none text-volt">
      <span className="font-display font-bold text-[64px] md:text-[88px] leading-[0.9]">{rank}</span>
      <span className="text-3xs md:text-[11px] font-bold tracking-[0.1em] text-[#B9B5D6]">RANK</span>
    </span>
  );

  return (
    <section className="bg-indigo text-snow px-6 md:px-10 py-8 md:py-10">
      <div className="max-w-[1200px] mx-auto flex flex-col md:flex-row md:flex-wrap gap-8 md:items-center">
        <div className="flex-[1_1_520px] min-w-0">
          {top}

          <div className={`flex items-baseline gap-4 md:gap-[18px] ${top ? "mt-3" : ""}`}>
            {rankBlock &&
              (rankHref ? (
                <Link href={rankHref} aria-label={`Rank ${rank} di leaderboard`} className="no-underline hover:opacity-85 transition-opacity">
                  {rankBlock}
                </Link>
              ) : (
                rankBlock
              ))}
            <h1 className="m-0 min-w-0 font-display font-bold text-4xl md:text-[52px] leading-[1.05] tracking-[-0.02em] break-words">
              {name}
            </h1>
          </div>

          {chips.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3.5">
              {chips.map((c) => (
                <span key={c.key} className="inline-flex items-center gap-1.5 rounded-full px-3 py-[5px] text-caption font-semibold bg-snow/12">
                  {c.dot && (
                    <span aria-hidden className="w-2.5 h-2.5 rounded-full flex-none shadow-[inset_0_0_0_1.5px_rgb(251_247_241/0.5)]" style={{ background: c.dot }} />
                  )}
                  {c.label}
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-5 md:mt-[22px]">
            {stats.map((s) => (
              <div key={s.label} className="p-3.5 rounded-[14px] bg-snow/8 min-w-0">
                <div className="text-3xs md:text-[11px] font-bold tracking-[0.1em] uppercase text-[#B9B5D6] truncate">{s.label}</div>
                <div className="mt-1 font-display font-bold text-2xl md:text-[26px] leading-tight truncate">{s.value}</div>
              </div>
            ))}
          </div>

          {footer && <div className="mt-5">{footer}</div>}
        </div>

        <div
          className={`relative flex-none w-[200px] sm:w-[240px] md:w-auto md:flex-[0_1_300px] md:min-w-[240px] aspect-[4/5] rounded-[20px] bg-[#2C2670] overflow-hidden items-center justify-center ${
            photo.src ? "flex" : "hidden md:flex"
          }`}
        >
          {photo.src ? (
            // eslint-disable-next-line @next/next/no-img-element -- storage or Google URL
            <img
              src={photo.src}
              alt={photo.alt}
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full ${photo.fit === "contain" ? "object-contain object-bottom" : "object-cover"}`}
            />
          ) : (
            <span aria-hidden className="w-24 h-24 rounded-full bg-volt text-ink font-display font-bold text-[34px] flex items-center justify-center">
              {initials(name)}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
