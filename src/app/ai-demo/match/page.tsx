import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { AiDemoBanner } from "@/components/ai/AiDemoBanner";
import { MatchView } from "@/components/ai/MatchView";
import { ACCOUNT_DEMO } from "@/lib/config";
import { demoAiMatch } from "@/lib/demoAi";
import { AI_LOCAL_STUDIO, localJobQuery } from "@/lib/aiLocal";
import { resolveDemoAi } from "@/lib/server/aiLocalJobs";

export const metadata: Metadata = { title: "Demo match — Basecamp AI", robots: { index: false } };

/**
 * /match/[id] with sample data, the real YouTube PoC (`?source=poc`) or a local studio result
 * (`?source=job&job=<id>`); `?tamu=1` = visitor without "Rating kamu".
 */
export default async function AiDemoMatchPage({
  searchParams,
}: {
  searchParams: Promise<{ tamu?: string; source?: string; job?: string }>;
}) {
  const { tamu, source, job } = await searchParams;
  // A result made in the admin AI studio (/admin/ai) opens in dev even without the demo flag
  if (!ACCOUNT_DEMO && !(AI_LOCAL_STUDIO && source === "job")) notFound();
  const ai = await resolveDemoAi(source, job);
  const baseMatch = ai.contract ? ai.contract.match : demoAiMatch;
  const query = ai.source === "job" && ai.jobId ? localJobQuery(ai.jobId) : "?source=poc";

  return (
    <PublicShell>
      <AiDemoBanner current="/ai-demo/match" source={ai.source} pocAvailable={ai.pocAvailable} jobId={ai.jobId} jobTitle={ai.jobTitle} jobWarnings={ai.jobWarnings} />
      <MatchView
        match={tamu ? { ...baseMatch, me: null } : baseMatch}
        profileHref={ai.contract ? `/akun-demo${query}` : "/akun-demo"}
      />
    </PublicShell>
  );
}
