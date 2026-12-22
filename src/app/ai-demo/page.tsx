import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { EventDetailClient } from "@/components/jadwal/EventDetailClient";
import { AiDemoBanner } from "@/components/ai/AiDemoBanner";
import { ACCOUNT_DEMO } from "@/lib/config";
import { AI_LOCAL_STUDIO } from "@/lib/aiLocal";
import { demoAiEvent, demoAiSession } from "@/lib/demoAi";
import { resolveDemoAi } from "@/lib/server/aiLocalJobs";

export const metadata: Metadata = { title: "Demo Basecamp AI — Basecamp Padel", robots: { index: false } };

/**
 * Preview of the Basecamp AI screens with sample data, real PoC AI output (`?source=poc`) or a
 * local studio result (`?source=job&job=<id>`).
 * Same gate as /akun-demo (NEXT_PUBLIC_ACCOUNT_DEMO=1); `?kosong=1` shows the empty state.
 */
export default async function AiDemoPage({
  searchParams,
}: {
  searchParams: Promise<{ kosong?: string; source?: string; job?: string }>;
}) {
  const { kosong, source, job } = await searchParams;
  // A result made in the admin AI studio (/admin/ai) opens in dev even without the demo flag
  if (!ACCOUNT_DEMO && !(AI_LOCAL_STUDIO && source === "job")) notFound();
  const ai = await resolveDemoAi(source, job);

  return (
    <PublicShell>
      <AiDemoBanner current="/ai-demo" source={ai.source} pocAvailable={ai.pocAvailable} jobId={ai.jobId} jobTitle={ai.jobTitle} jobWarnings={ai.jobWarnings} />
      <EventDetailClient
        event={ai.event ?? demoAiEvent}
        matches={null}
        queryTab="rekaman"
        showRecording
        aiSession={kosong ? null : ai.contract ? ai.contract.session : demoAiSession}
      />
    </PublicShell>
  );
}
