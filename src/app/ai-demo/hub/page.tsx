import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { AiDemoBanner } from "@/components/ai/AiDemoBanner";
import { AiHubView } from "@/components/ai/AiHubView";
import { ACCOUNT_DEMO } from "@/lib/config";
import { demoAiHub, demoAiMyMatches } from "@/lib/demoAi";

export const metadata: Metadata = { title: "Demo hub — Basecamp AI", robots: { index: false } };

/** /ai with sample data (NEXT_PUBLIC_ACCOUNT_DEMO=1); `?kosong=1` = nothing recorded, `?tamu=1` = signed out. */
export default async function AiDemoHubPage({ searchParams }: { searchParams: Promise<{ kosong?: string; tamu?: string }> }) {
  if (!ACCOUNT_DEMO) notFound();
  const { kosong, tamu } = await searchParams;
  return (
    <PublicShell>
      <AiDemoBanner current="/ai-demo/hub" />
      <AiHubView
        hub={kosong ? null : demoAiHub}
        myMatches={kosong || tamu ? [] : demoAiMyMatches}
        signedIn={!tamu}
        loginHref="/masuk"
        exampleProfileHref="/akun-demo"
        today="2026-11-26"
      />
    </PublicShell>
  );
}
