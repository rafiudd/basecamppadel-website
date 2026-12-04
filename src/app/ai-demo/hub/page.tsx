import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { AiDemoBanner } from "@/components/ai/AiDemoBanner";
import { AiHubView } from "@/components/ai/AiHubView";
import { ACCOUNT_DEMO } from "@/lib/config";
import { demoAiHub, demoAiMyMatches } from "@/lib/demoAi";
import { getPocAiPayload } from "@/lib/pocAiData";

export const metadata: Metadata = { title: "Demo hub — Basecamp AI", robots: { index: false } };

/** /ai with sample data or real YouTube PoC (`?source=poc`); `?kosong=1` = nothing recorded, `?tamu=1` = signed out. */
export default async function AiDemoHubPage({
  searchParams,
}: {
  searchParams: Promise<{ kosong?: string; tamu?: string; source?: string }>;
}) {
  if (!ACCOUNT_DEMO) notFound();
  const { kosong, tamu, source } = await searchParams;
  const poc = await getPocAiPayload();
  const usePoc = source === "poc" && poc !== null;

  return (
    <PublicShell>
      <AiDemoBanner current="/ai-demo/hub" source={usePoc ? "poc" : "sample"} pocAvailable={poc !== null} />
      <AiHubView
        hub={kosong ? null : usePoc ? poc.hub : demoAiHub}
        myMatches={kosong || tamu ? [] : usePoc ? poc.myMatches : demoAiMyMatches}
        signedIn={!tamu}
        loginHref="/masuk"
        exampleProfileHref={usePoc ? "/akun-demo?source=poc" : "/akun-demo"}
        today={usePoc ? "2026-11-14" : "2026-11-26"}
      />
    </PublicShell>
  );
}
