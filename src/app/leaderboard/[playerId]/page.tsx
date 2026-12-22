import Link from "next/link";
import type { Metadata } from "next";
import { PublicShell } from "@/components/PublicShell";
import { PlayerHero } from "@/components/player/PlayerHero";
import { EventHistoryRow, HistoryCardHead, MatchHistoryRow, historyCard, historyKind } from "@/components/player/HistoryRows";
import { YOUTUBE_URL } from "@/lib/config";
import { getPlayerById } from "@/lib/leaderboard";
import { getLiveMatch } from "@/lib/queries";
import { getAdminUser } from "@/lib/auth";
import { getAccount } from "@/lib/account";
import { loadCoaching } from "@/lib/profileData";
import type { CoachReport } from "@/lib/coachingRules";
import { LEVEL_DEFINITIONS, type PlayerLevelName } from "@/lib/coaching";

export const revalidate = 0;

type Props = { params: Promise<{ playerId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { playerId } = await params;
  const player = await getPlayerById(playerId);
  const name = player ? player.name : "Player";
  return { title: `${name} — Basecamp Padel` };
}

export default async function PlayerPage({ params }: Props) {
  const { playerId } = await params;
  const [{ isAdmin, isCoach }, player, liveMatch, account] = await Promise.all([
    getAdminUser(),
    getPlayerById(playerId),
    getLiveMatch(),
    getAccount(),
  ]);

  const canSeeLevelName = isAdmin || isCoach;

  if (!player) {
    return (
      <PublicShell>
        <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 bg-snow text-ink">
          <p className="font-bold text-lg">Pemain tidak ditemukan.</p>
          <Link href="/leaderboard" className="text-sm text-indigo hover:underline">
            ← Kembali ke Leaderboard
          </Link>
        </div>
      </PublicShell>
    );
  }

  // Coach notes are personal: only the logged-in player they belong to can read them. An
  // anonymous visitor sees a locked teaser; a visitor logged in as someone else sees nothing here.
  const isOwnPlayer = account.profile?.player_id === player.id;
  const { reports: coachReports } = isOwnPlayer
    ? await loadCoaching(account.supabase, player.id)
    : { reports: [] as CoachReport[] };

  const isCurrentlyPlayingLive = Boolean(
    liveMatch &&
      liveMatch.is_live &&
      (liveMatch.team_a_player_ids?.includes(player.id) ||
        liveMatch.team_b_player_ids?.includes(player.id))
  );

  const totalMatches = player.wins + player.losses;
  const winRate = totalMatches > 0 ? Math.round((player.wins / totalMatches) * 100) : 0;
  const levelColor =
    LEVEL_DEFINITIONS[player.level as PlayerLevelName]?.color || player.level_color || "#FFD43B";

  return (
    <PublicShell>
      <PlayerHero
        top={
          <Link href="/leaderboard" className="no-underline text-caption font-semibold text-[#B9B5D6] hover:text-volt transition-colors">
            ← Leaderboard
          </Link>
        }
        rank={player.rank}
        name={player.name}
        chips={[
          { key: "gender", label: player.gender },
          { key: "level", label: canSeeLevelName ? player.level || "Beginner" : "Level", dot: levelColor },
          ...(player.city ? [{ key: "city", label: player.city }] : []),
          ...(isCurrentlyPlayingLive ? [{ key: "live", label: "Lagi main", dot: "#FF5A3C" }] : []),
        ]}
        stats={[
          { label: "Poin", value: player.points },
          { label: "Rank", value: `#${player.rank}` },
          { label: "W–L", value: `${player.wins}–${player.losses}` },
          { label: "Win rate", value: totalMatches > 0 ? `${winRate}%` : "–" },
        ]}
        photo={{
          src:
            player.photo_url ||
            (player.gender?.toLowerCase() === "women" ? "/images/player-placeholder-women.svg" : "/images/player-placeholder-men.svg"),
          alt: `Foto ${player.name}`,
          fit: "contain",
        }}
      />

      {/* Content section */}
      <section className="bg-snow px-6 md:px-10 py-8 md:py-10">
        <div className="w-full max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6 items-start">
          {/* Left Column: Events & Matches */}
          <div className="flex flex-col gap-6">
            {/* Riwayat Event */}
            {player.events && player.events.length > 0 && (
              <section className={historyCard}>
                <HistoryCardHead title="Riwayat event" meta={`Total ${player.points} poin`} />
                {player.events.map((ev, i) => (
                  <EventHistoryRow
                    key={i}
                    date={ev.date}
                    title={ev.title}
                    kind={historyKind(ev.type)}
                    detail={ev.stage}
                    points={ev.points || null}
                    href={ev.slug ? `/jadwal/${ev.slug}` : undefined}
                  />
                ))}
              </section>
            )}

            {/* Catatan Coach (Publikasi Coaching) — personal, so it's gated by who's logged in */}
            {!account.user ? (
              <LockedCoachNotes playerId={player.id} />
            ) : (
              isOwnPlayer && (
                <div className="bg-white border border-ink/8 rounded-2xl p-6 flex flex-col gap-4 text-ink shadow-xs">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="font-display font-bold text-xl m-0">Catatan Coach</h2>
                    {coachReports.length > 0 && (
                      <span className="text-xs font-semibold text-ink/60">
                        {coachReports.length} evaluasi tercatat
                      </span>
                    )}
                  </div>
                  {coachReports.length === 0 ? (
                    <p className="text-sm text-ink/60 m-0">Belum ada catatan coach untuk kamu.</p>
                  ) : (
                    <div className="flex flex-col divide-y divide-ink/8">
                      {coachReports.map((r) => (
                        <div key={r.id} className="py-3 flex flex-col gap-2 text-sm">
                          <div className="flex items-center justify-between text-xs text-ink/60 flex-wrap gap-1">
                            <span className="font-bold text-ink">
                              {r.session.title || "Sesi Coaching"}
                            </span>
                            <span>
                              {r.session.session_date}{" "}
                              {r.session.coach_name ? `· Coach ${r.session.coach_name}` : ""}
                            </span>
                          </div>
                          {r.evaluation.length > 0 && (
                            <div className="bg-ink/3 p-3 rounded-xl flex flex-col gap-1">
                              <span className="text-2xs uppercase tracking-wider font-bold text-indigo">
                                Evaluasi
                              </span>
                              <p className="text-xs text-ink/80 whitespace-pre-line m-0">
                                {r.evaluation.join("\n")}
                              </p>
                            </div>
                          )}
                          {r.next_practice.length > 0 && (
                            <div className="bg-volt/10 border border-volt/30 p-3 rounded-xl flex flex-col gap-1">
                              <span className="text-2xs uppercase tracking-wider font-bold text-ink">
                                Latihan Berikutnya
                              </span>
                              <p className="text-xs text-ink/80 whitespace-pre-line m-0">
                                {r.next_practice.join("\n")}
                              </p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            )}

            {/* Riwayat Match Terakhir */}
            {player.matches && player.matches.length > 0 ? (
              <section className={historyCard}>
                <HistoryCardHead title="Match terakhir" meta={`${player.matches.length} match tercatat`} />
                {player.matches.map((m, i) => (
                  <MatchHistoryRow
                    key={i}
                    vs={`vs ${m.opponents}`}
                    meta={[m.partner && `bareng ${m.partner}`, m.round, m.court].filter(Boolean).join(" · ")}
                    score={m.score}
                    result={m.status === "live" ? "live" : m.isWin === null ? null : m.isWin ? "W" : "L"}
                    streamUrl={m.streamUrl}
                  />
                ))}
              </section>
            ) : (
              <div className={`${historyCard} text-center text-ink/60`}>Belum ada riwayat match yang tercatat untuk pemain ini.</div>
            )}
          </div>

          {/* Right Column: Breakdown & Live info */}
          <div className="flex flex-col gap-6">
            <div className="bg-white border border-ink/8 rounded-2xl p-6 flex flex-col gap-3 text-ink shadow-xs">
              <h2 className="font-display font-bold text-xl m-0">Ringkasan Pemain</h2>
              <div className="flex justify-between items-center py-2 border-b border-ink/8 text-sm">
                <span className="text-ink/70">Level Permainan</span>
                <span className="font-bold text-ink flex items-center gap-2">
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-ink/20 inline-block"
                    style={{ backgroundColor: levelColor }}
                  />
                  {canSeeLevelName && <span>{player.level || "Beginner"}</span>}
                </span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-ink/8 text-sm">
                <span className="text-ink/70">Domisili / Region</span>
                <span className="font-bold text-ink">{player.city || "–"}</span>
              </div>
              <div className="flex justify-between items-center py-2 text-sm">
                <span className="font-bold text-ink">Total Poin</span>
                <span className="font-bold text-indigo text-base">{player.points} poin</span>
              </div>
            </div>

            {isCurrentlyPlayingLive && (
              <div className="bg-indigo rounded-2xl p-6 flex flex-col gap-3 text-snow">
                <div className="flex items-center gap-2 text-xs font-bold tracking-[0.08em] text-coral uppercase">
                  <span className="w-2 h-2 rounded-full bg-coral animate-livepulse" />
                  Lagi main sekarang
                </div>
                <p className="font-sans text-sm text-snow/80 leading-relaxed m-0">
                  {player.name} sedang bertanding di{" "}
                  {liveMatch?.session_label || "sesi Basecamp Padel"}.
                </p>
                <a
                  href={liveMatch?.stream_url || YOUTUBE_URL}
                  target="_blank"
                  rel="noopener"
                  className="mt-2 text-center no-underline bg-coral text-ink rounded-full py-3 px-4 font-sans font-bold text-sm transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  Tonton live stream
                </a>
              </div>
            )}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}

/** Blurred preview of the "Catatan Coach" card for a visitor who isn't logged in. */
function LockedCoachNotes({ playerId }: { playerId: string }) {
  const nextHref = `/masuk?next=${encodeURIComponent(`/leaderboard/${playerId}`)}`;
  return (
    <div className="relative bg-white border border-ink/8 rounded-2xl p-6 flex flex-col gap-4 text-ink shadow-xs overflow-hidden">
      <h2 className="font-display font-bold text-xl m-0">Catatan Coach</h2>
      <div aria-hidden className="flex flex-col gap-2 blur-[6px] select-none pointer-events-none">
        <div className="h-3.5 w-2/3 rounded bg-ink/15" />
        <div className="h-20 rounded-xl bg-ink/6" />
        <div className="h-3.5 w-1/2 rounded bg-ink/15" />
        <div className="h-16 rounded-xl bg-volt/15" />
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/60 px-6 text-center">
        <span className="w-10 h-10 rounded-full bg-indigo/10 text-indigo flex items-center justify-center">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="11" width="16" height="9" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
        </span>
        <p className="text-sm font-semibold text-ink m-0">Masuk untuk lihat catatan coach kamu</p>
        <Link
          href={nextHref}
          className="no-underline bg-coral text-ink rounded-full py-2.5 px-5 font-sans font-bold text-sm transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          Masuk
        </Link>
      </div>
    </div>
  );
}
