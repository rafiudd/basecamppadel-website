import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { EventDetailClient } from "@/components/jadwal/EventDetailClient";
import { AiDemoBanner } from "@/components/ai/AiDemoBanner";
import { ACCOUNT_DEMO } from "@/lib/config";
import { demoAiEvent, demoAiSession } from "@/lib/demoAi";

export const metadata: Metadata = { title: "Demo Basecamp AI — Basecamp Padel", robots: { index: false } };

/**
 * Preview of the Basecamp AI screens with sample data, before the backend exists. Same gate as
 * /akun-demo (NEXT_PUBLIC_ACCOUNT_DEMO=1); `?kosong=1` shows the empty state.
 */
export default async function AiDemoPage({ searchParams }: { searchParams: Promise<{ kosong?: string }> }) {
  if (!ACCOUNT_DEMO) notFound();
  const { kosong } = await searchParams;

  return (
    <PublicShell>
      <AiDemoBanner current="/ai-demo" />
      <EventDetailClient
        event={demoAiEvent}
        matches={null}
        queryTab="rekaman"
        showRecording
        aiSession={kosong ? null : demoAiSession}
      />
    </PublicShell>
  );
}
