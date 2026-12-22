import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { AiDemoBanner } from "@/components/ai/AiDemoBanner";
import { AiHubView } from "@/components/ai/AiHubView";
import { ACCOUNT_DEMO } from "@/lib/config";
import { demoAiHub, demoAiMyMatches } from "@/lib/demoAi";
import { AI_LOCAL_STUDIO, localJobQuery } from "@/lib/aiLocal";
import { resolveDemoAi } from "@/lib/server/aiLocalJobs";

export const metadata: Metadata = { title: "Demo hub — Basecamp AI", robots: { index: false } };

/**
 * /ai with sample data, the real YouTube PoC (`?source=poc`) or a local studio result (`?source=job&job=<id>`);
 * `?kosong=1` = nothing recorded, `?tamu=1` = signed out.
 */
export default async function AiDemoHubPage({
  searchParams,
}: {
  searchParams: Promise<{ kosong?: string; tamu?: string; source?: string; job?: string }>;
}) {
  const { kosong, tamu, source, job } = await searchParams;
  // A result made in the admin AI studio (/admin/ai) opens in dev even without the demo flag
  if (!ACCOUNT_DEMO && !(AI_LOCAL_STUDIO && source === "job")) notFound();
  const ai = await resolveDemoAi(source, job);
  const data = ai.contract;
  const query = ai.source === "job" && ai.jobId ? localJobQuery(ai.jobId) : "?source=poc";

  return (
    <PublicShell>
      <AiDemoBanner current="/ai-demo/hub" source={ai.source} pocAvailable={ai.pocAvailable} jobId={ai.jobId} jobTitle={ai.jobTitle} jobWarnings={ai.jobWarnings} />
      <AiHubView
        hub={kosong ? null : data ? data.hub : demoAiHub}
        myMatches={kosong || tamu ? [] : data ? data.myMatches : demoAiMyMatches}
        signedIn={!tamu}
        loginHref="/masuk"
        exampleProfileHref={data ? `/akun-demo${query}` : "/akun-demo"}
        today={data ? (data.hub.sessions[0]?.date ?? "2026-11-14") : "2026-11-26"}
      />
    </PublicShell>
  );
}
