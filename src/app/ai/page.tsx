import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { AiHubView } from "@/components/ai/AiHubView";
import { ACCOUNT_DEMO, BASECAMP_AI_LIVE } from "@/lib/config";
import { getAccount } from "@/lib/account";
import { loadAiHub, loadAiMyMatches } from "@/lib/server/basecampAiStore";
import { todayWib } from "@/lib/calendar";

export const metadata: Metadata = {
  title: "Basecamp AI — Basecamp Padel",
  description: "Rekaman dan analisis AI dari sesi di court partner Basecamp Padel.",
};

/** /ai — the Basecamp AI hub (the nav's "Basecamp AI" once NEXT_PUBLIC_BASECAMP_AI=1). */
export default async function AiPage() {
  if (!BASECAMP_AI_LIVE) notFound();
  const account = await getAccount();
  const [hub, myMatches] = await Promise.all([
    loadAiHub(),
    loadAiMyMatches(account.profile?.player_id),
  ]);

  return (
    <PublicShell>
      <AiHubView
        hub={hub}
        myMatches={myMatches}
        signedIn={Boolean(account.user)}
        loginHref={`/masuk?next=${encodeURIComponent("/ai")}`}
        exampleProfileHref={ACCOUNT_DEMO ? "/akun-demo" : undefined}
        today={todayWib()}
      />
    </PublicShell>
  );
}
