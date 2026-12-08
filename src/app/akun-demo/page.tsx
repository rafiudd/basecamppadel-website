import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DemoBanner } from "@/components/account/DemoBanner";
import { ProfileView, parseTab } from "@/components/account/profile/ProfileView";
import { demoSignOut } from "./actions";
import { ACCOUNT_DEMO } from "@/lib/config";
import { AI_LOCAL_STUDIO } from "@/lib/aiLocal";
import { COACHING_SKILLS } from "@/lib/coachingSkills";
import { LEVEL_DEFINITIONS } from "@/lib/coaching";
import { demoCandidates, demoHistory, demoNextSession, demoAiStats, demoProfile, demoRecord, demoReports } from "@/lib/demoAccount";
import { resolveDemoAi } from "@/lib/server/aiLocalJobs";
import { createClient } from "@/lib/supabase/server";
import { getPinMissions } from "@/lib/server/pinJourney";

export const metadata: Metadata = { title: "Demo profil — Basecamp Padel", robots: { index: false } };

/** /akun with sample data and no login (development, or NEXT_PUBLIC_ACCOUNT_DEMO=1). */
export default async function AkunDemoPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; coach?: string; year?: string; klaim?: string; kosong?: string; source?: string; job?: string }>;
}) {
  const params = await searchParams;
  // A result made in the admin AI studio (/admin/ai) opens in dev even without the demo flag
  if (!ACCOUNT_DEMO && !(AI_LOCAL_STUDIO && params.source === "job")) notFound();
  const pending = !!params.klaim; // after "Ini saya" in the demo: waiting for the admin, no data yet
  const empty = pending || !!params.kosong;
  const ai = await resolveDemoAi(params.source, params.job);
  const missionsByLevel = await getPinMissions(await createClient());

  return (
    <ProfileView
      profile={{ ...demoProfile, player_id: pending ? null : demoProfile.player_id, claim_player_id: pending ? demoCandidates[0].id : null }}
      tab={parseTab(params.tab, true)}
      showJourney
      missionsByLevel={missionsByLevel}
      coach={params.coach}
      year={params.year}
      claimedName={demoCandidates[0].name}
      skills={COACHING_SKILLS}
      reports={empty ? [] : demoReports}
      level={empty ? null : { name: "Low Bronze", color: LEVEL_DEFINITIONS["Low Bronze"].color }}
      history={empty ? { history: [], awards: [], events: [] } : demoHistory}
      nextSession={demoNextSession}
      points={empty ? 0 : demoRecord.points}
      playerName="Nadia"
      wins={empty ? 0 : demoRecord.wins}
      losses={empty ? 0 : demoRecord.losses}
      rank={empty ? null : demoRecord.rank}
      showAi
      aiStats={empty ? null : ai.contract ? ai.contract.playerStats : demoAiStats}
      basePath="/akun-demo"
      banner={
        <DemoBanner current="/akun-demo">
          Lihat keadaan{" "}
          <Link href={empty && !pending ? "/akun-demo" : "/akun-demo?kosong=1"} className="font-bold text-ink">
            {empty && !pending ? "dengan data" : "belum ada data"}
          </Link>{" "}
          atau{" "}
          <Link href={pending ? "/akun-demo" : "/akun-demo?klaim=1"} className="font-bold text-ink">
            {pending ? "sudah tersambung" : "menunggu verifikasi admin"}
          </Link>
        </DemoBanner>
      }
      signOutAction={demoSignOut}
    />
  );
}
