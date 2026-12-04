import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { MatchView } from "@/components/ai/MatchView";
import { BASECAMP_AI_LIVE } from "@/lib/config";
import { loadAiMatch } from "@/lib/server/basecampAiStore";

export const metadata: Metadata = { title: "Match — Basecamp AI", robots: { index: false } };

type Props = { params: Promise<{ id: string }> };

/** /match/[id]: one recorded match (Basecamp AI). 404 until the feature is live and the match exists. */
export default async function MatchPage({ params }: Props) {
  if (!BASECAMP_AI_LIVE) notFound();
  const { id } = await params;
  const match = await loadAiMatch(id, { includeFeaturedMe: id.startsWith("poc-") });
  if (!match) notFound();

  return (
    <PublicShell>
      <MatchView match={match} profileHref={match.me ? "/akun" : undefined} />
    </PublicShell>
  );
}
