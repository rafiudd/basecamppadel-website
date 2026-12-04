import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { AiDemoBanner } from "@/components/ai/AiDemoBanner";
import { MatchView } from "@/components/ai/MatchView";
import { ACCOUNT_DEMO } from "@/lib/config";
import { demoAiMatch } from "@/lib/demoAi";
import { getPocAiPayload } from "@/lib/pocAiData";

export const metadata: Metadata = { title: "Demo match — Basecamp AI", robots: { index: false } };

/** /match/[id] with sample data or real YouTube PoC (`?source=poc`); `?tamu=1` = visitor without "Rating kamu". */
export default async function AiDemoMatchPage({
  searchParams,
}: {
  searchParams: Promise<{ tamu?: string; source?: string }>;
}) {
  if (!ACCOUNT_DEMO) notFound();
  const { tamu, source } = await searchParams;
  const poc = await getPocAiPayload();
  const usePoc = source === "poc" && poc !== null;
  const baseMatch = usePoc ? poc.match : demoAiMatch;

  return (
    <PublicShell>
      <AiDemoBanner current="/ai-demo/match" source={usePoc ? "poc" : "sample"} pocAvailable={poc !== null} />
      <MatchView
        match={tamu ? { ...baseMatch, me: null } : baseMatch}
        profileHref={usePoc ? "/akun-demo?source=poc" : "/akun-demo"}
      />
    </PublicShell>
  );
}
