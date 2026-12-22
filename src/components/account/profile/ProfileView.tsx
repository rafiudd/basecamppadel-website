import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";
import { ActionForm } from "@/components/admin/ActionForm";
import type { ActionState } from "@/lib/actionState";
import type { Profile } from "@/lib/database.types";
import { profilePhoto } from "@/lib/accountRules";
import {
  categoryAverages,
  eventHistory,
  filterReports,
  recurringWeakSkills,
  reportFilterOptions,
  reportSummaries,
  sessionAverages,
  skillBoards,
  strongestAndWeakest,
  type AwardRow,
  type CoachReport,
  type EventRow,
  type HistoryRow,
  type NextSession,
  type SkillDef,
} from "@/lib/coachingRules";
import { LEVEL_PIN, type PlayerLevelName } from "@/lib/coaching";
import { PIN_MISSIONS, type PinMission } from "@/lib/pinJourney";
import { StatsTab } from "./StatsTab";
import { AiStatsCard } from "./AiStatsCard";
import type { AiPlayerStats } from "@/lib/basecampAi";
import { NotesTab } from "./NotesTab";
import { HistoryTab } from "./HistoryTab";
import { JourneyTab, pinProgress } from "./JourneyTab";
import { PlayerHero, type HeroChip, type HeroStat } from "@/components/player/PlayerHero";
import type { ProfilePin, RecommendedClass } from "./SideCards";

const HAND = { R: "Tangan kanan", L: "Tangan kiri" } as const;
const POSITION = { right: "Posisi kanan", left: "Posisi kiri", both: "Posisi bebas" } as const;
const TABS = [
  { id: "statistik", label: "Statistik" },
  { id: "catatan", label: "Catatan coach" },
  { id: "riwayat", label: "Riwayat event" },
  { id: "journey", label: "Journey pin" },
] as const;
export type ProfileTab = (typeof TABS)[number]["id"];

/** `showJourney` gates the "journey" tab (see PIN_JOURNEY_LIVE) — a direct `?tab=journey` falls back too. */
export function parseTab(tab: string | undefined, showJourney = true): ProfileTab {
  if (tab === "notes") return "catatan";
  if (tab === "journey" && !showJourney) return "statistik";
  return TABS.some((t) => t.id === tab) ? (tab as ProfileTab) : "statistik";
}


/** Outline pill on the indigo header ("Edit profil"). */
const headerButton =
  "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-full border border-snow/35 bg-transparent text-snow font-semibold text-sm no-underline whitespace-nowrap hover:border-volt hover:text-volt";

/** Quiet "Keluar" in the header's bottom-right corner. */
const signOutButton =
  "inline-flex items-center gap-1.5 min-h-10 px-1 bg-transparent border-none text-snow/70 font-semibold text-sm no-underline whitespace-nowrap hover:text-volt";

function SignOutLabel() {
  return (
    <>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
      Keluar
    </>
  );
}

/** Level set by the coaching assessments (players.level / level_color). */
export type ProfileLevel = { name: string; color: string };

/** The player profile (D.1–D.5), shared by /akun (real data) and /akun-demo (sample data). */
export function ProfileView({
  profile,
  googleAvatar,
  tab,
  coach,
  year,
  tersambung,
  claimedName,
  skills,
  reports,
  level,
  history,
  nextSession,
  recommendedClasses = [],
  points,
  wins,
  losses,
  rank = null,
  playerName,
  basePath,
  banner,
  showJourney = true,
  showAi = false,
  aiStats = null,
  missionsByLevel = PIN_MISSIONS,
  signOutAction,
}: {
  profile: Pick<Profile, "nickname" | "full_name" | "gender" | "region" | "dominant_hand" | "position" | "photo_url" | "photo_source" | "player_id" | "claim_player_id">;
  /** Google account picture: shown while no photo is saved, unless the player chose no photo (profilePhoto). */
  googleAvatar?: string | null;
  tab: ProfileTab;
  coach?: string;
  year?: string;
  tersambung?: boolean;
  claimedName?: string | null;
  skills: SkillDef[];
  reports: CoachReport[];
  level?: ProfileLevel | null;
  history: { history: HistoryRow[]; awards: AwardRow[]; events: EventRow[] };
  /** The nearest open coaching session ("Sesi berikutnya"). */
  nextSession?: NextSession | null;
  /** Published classes matching the player's current pin ("Kelas buat kamu"). */
  recommendedClasses?: RecommendedClass[];
  /** The leaderboard's numbers (players.points / wins / losses). */
  points: number;
  wins: number;
  losses: number;
  /** Leaderboard rank (getPlayerRank); null when the account has no ranked player. */
  rank?: number | null;
  /** players.name, to tell the player's teammate apart in team names ("Nadia / Salsa"). */
  playerName?: string | null;
  basePath: string;
  banner?: React.ReactNode;
  /** Shows the "Journey pin" tab (see PIN_JOURNEY_LIVE) — defaults on so the demo page can skip it. */
  showJourney?: boolean;
  /** Shows "Statistik AI" on the Statistik tab (BASECAMP_AI_LIVE; the demo always shows it). */
  showAi?: boolean;
  /** getAiPlayerStats(); null = nothing recorded yet (empty state). */
  aiStats?: AiPlayerStats | null;
  /** Missions per level — admin-editable (/admin/coaching/pin-journey), defaults to the hardcoded table. */
  missionsByLevel?: Record<PlayerLevelName, PinMission[]>;
  /** "Keluar", next to "Edit profil" (a server-action form, or a plain link in the demo). */
  /** Signs the player out ("Keluar" asks to confirm first); the demo passes a stand-in. */
  signOutAction: (state: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  const boards = skillBoards(skills, reports);
  const { best, weakest } = strongestAndWeakest(boards);
  const pin: ProfilePin | null = level ? { name: LEVEL_PIN[level.name as PlayerLevelName] ?? level.name, color: level.color } : null;
  const averages = sessionAverages(reports);
  const latest = filterReports(reports, {})[0] ?? null;
  const events = eventHistory(history.history, history.awards, history.events, {
    ownName: playerName ?? profile.nickname,
    coaching: reports,
  });

  const displayName = profile.full_name || profile.nickname; // the design's header shows the full name
  const played = wins + losses;
  const chips: HeroChip[] = [
    { key: "gender", label: profile.gender === "F" ? "Women" : "Men" },
    ...(pin ? [{ key: "pin", label: pin.name, dot: pin.color }] : []),
    ...[profile.region, profile.dominant_hand && HAND[profile.dominant_hand], profile.position && POSITION[profile.position]]
      .filter((c): c is string => Boolean(c))
      .map((c) => ({ key: c, label: c })),
  ];
  const stats: HeroStat[] = [
    { label: "Poin", value: points },
    { label: "Rank", value: rank ? `#${rank}` : "–" },
    { label: "W–L", value: `${wins}–${losses}` },
    { label: "Win rate", value: played ? `${Math.round((wins / played) * 100)}%` : "–" },
  ];

  return (
    <PublicShell>
      {banner}
      {/* D.1 header: the v3 player hero */}
      <PlayerHero
        top={
          <div className="flex flex-wrap items-center gap-2.5 text-caption text-[#B9B5D6]">
            <span className="px-2.5 py-[3px] rounded-full bg-volt text-ink font-bold">Profil saya</span>
            <span>Halaman ini cuma kelihatan lengkap buat kamu</span>
          </div>
        }
        rank={rank}
        rankHref={profile.player_id ? `/leaderboard/${profile.player_id}` : undefined}
        name={displayName}
        chips={chips}
        stats={stats}
        photo={{ src: profilePhoto(profile, googleAvatar ?? null), alt: `Foto ${displayName}` }}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link href={`${basePath}/edit`} className={headerButton}>
              Edit profil
            </Link>
            <ActionForm
              action={signOutAction}
              successText={false}
              confirmText="Yakin mau keluar dari akun Basecamp Padel?"
              confirmLabel="Ya, keluar"
              className="flex-none"
            >
              <button type="submit" className={signOutButton}>
                <SignOutLabel />
              </button>
            </ActionForm>
          </div>
        }
      />

      <nav aria-label="Profil" className="bg-white border-b border-ink/8 px-6 md:px-10 sticky top-[calc(3.5rem+env(safe-area-inset-top))] md:top-[88px] z-20">
        <div className="max-w-[1200px] mx-auto flex overflow-x-auto">
          {TABS.filter((t) => t.id !== "journey" || showJourney).map((t) => (
            <Link
              key={t.id}
              href={t.id === "statistik" ? basePath : `${basePath}?tab=${t.id}`}
              scroll={false}
              aria-current={tab === t.id ? "page" : undefined}
              className={`no-underline py-3.5 px-1 mr-6 md:mr-7 font-bold text-input whitespace-nowrap border-b-3 ${
                tab === t.id ? "text-indigo border-coral" : "text-ink/60 border-transparent hover:text-ink"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </div>
      </nav>

      <div className="px-6 md:px-10 py-6 md:py-8">
        <div className="max-w-[1200px] mx-auto flex flex-col gap-5 text-ink">
          {tersambung && profile.player_id && (
            <div role="status" className="rounded-xl bg-win/12 text-[#23794A] px-4 py-3 text-sm font-semibold">
              Akun kamu tersambung ke data pemain lama. Poin, riwayat, dan catatannya sudah muncul di sini.
            </div>
          )}
          {profile.claim_player_id && (
            <div role="status" className="rounded-xl bg-volt/30 px-4 py-3 text-sm leading-copy">
              <b>Menunggu verifikasi admin.</b> Kamu mengaku sebagai <b>{claimedName ?? "pemain lama"}</b>. Setelah disetujui,
              poin, riwayat, dan catatannya langsung muncul di akun ini.
            </div>
          )}

          {tab === "statistik" && showAi && <AiStatsCard stats={aiStats} />}
          {tab === "statistik" && (
            <StatsTab
              boards={boards}
              radar={categoryAverages(boards, reports)}
              averages={averages}
              latest={latest}
              nextSession={nextSession}
              basePath={basePath}
              pin={showJourney ? pinProgress(level, boards, reports.length, missionsByLevel) : null}
              aiDraft={showAi && aiStats !== null}
            />
          )}
          {tab === "catatan" && (
            <NotesTab
              shown={filterReports(reports, { coach, year })}
              newestId={latest?.id ?? null}
              summaries={reportSummaries(skills, reports)}
              {...reportFilterOptions(reports)}
              coach={coach}
              year={year}
              recurring={recurringWeakSkills(boards, reports)}
              pin={pin}
              best={best}
              weakest={weakest}
              nextSession={nextSession}
              recommendedClasses={recommendedClasses}
              basePath={basePath}
            />
          )}
          {tab === "riwayat" && (
            <HistoryTab entries={events} points={points} wins={wins} losses={losses} coachingSessions={reports.length} nextSession={nextSession} basePath={basePath} />
          )}
          {tab === "journey" && showJourney && (
            <JourneyTab
              level={level ?? null}
              boards={boards}
              sessionsCount={reports.length}
              nextSession={nextSession}
              missionsByLevel={missionsByLevel}
            />
          )}

        </div>
      </div>
    </PublicShell>
  );
}
