import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { AiDemoBanner } from "@/components/ai/AiDemoBanner";
import { MatchView } from "@/components/ai/MatchView";
import { ACCOUNT_DEMO } from "@/lib/config";
import { demoAiMatch } from "@/lib/demoAi";

export const metadata: Metadata = { title: "Demo match — Basecamp AI", robots: { index: false } };

/** /match/[id] with sample data (NEXT_PUBLIC_ACCOUNT_DEMO=1); `?tamu=1` = a visitor without "Rating kamu". */
export default async function AiDemoMatchPage({ searchParams }: { searchParams: Promise<{ tamu?: string }> }) {
  if (!ACCOUNT_DEMO) notFound();
  const { tamu } = await searchParams;
  return (
    <PublicShell>
      <AiDemoBanner current="/ai-demo/match" />
      <MatchView match={tamu ? { ...demoAiMatch, me: null } : demoAiMatch} profileHref="/akun-demo" />
    </PublicShell>
  );
}
