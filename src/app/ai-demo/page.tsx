import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { EventDetailClient } from "@/components/jadwal/EventDetailClient";
import { AiDemoBanner } from "@/components/ai/AiDemoBanner";
import { ACCOUNT_DEMO } from "@/lib/config";
import { demoAiEvent, demoAiSession } from "@/lib/demoAi";
import { getPocAiPayload, pocAiEvent } from "@/lib/pocAiData";

export const metadata: Metadata = { title: "Demo Basecamp AI — Basecamp Padel", robots: { index: false } };

/**
 * Preview of the Basecamp AI screens with sample data or real PoC AI output (`?source=poc`).
 * Same gate as /akun-demo (NEXT_PUBLIC_ACCOUNT_DEMO=1); `?kosong=1` shows the empty state.
 */
export default async function AiDemoPage({
  searchParams,
}: {
  searchParams: Promise<{ kosong?: string; source?: string }>;
}) {
  if (!ACCOUNT_DEMO) notFound();
  const { kosong, source } = await searchParams;
  const poc = await getPocAiPayload();
  const usePoc = source === "poc" && poc !== null;

  return (
    <PublicShell>
      <AiDemoBanner current="/ai-demo" source={usePoc ? "poc" : "sample"} pocAvailable={poc !== null} />
      <EventDetailClient
        event={usePoc ? pocAiEvent : demoAiEvent}
        matches={null}
        queryTab="rekaman"
        showRecording
        aiSession={kosong ? null : usePoc ? poc.session : demoAiSession}
      />
    </PublicShell>
  );
}
