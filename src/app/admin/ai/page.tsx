import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/auth";
import { PageHeader } from "@/components/ui/PageHeader";
import { AiLocalStudio } from "@/components/ai/local/AiLocalStudio";
import { AI_LOCAL_STUDIO } from "@/lib/aiLocal";

export const metadata = { title: "Basecamp AI (lokal) — Admin" };

/**
 * Admin test bench for Basecamp AI: runs the poc-ai/ pipeline on this machine (Python + GPU), from a
 * full YouTube live (scan → cut per match → analyse) or a single match. Results stay in poc-ai/jobs/
 * and are viewed on the /ai-demo screens; nothing is written to Supabase, MongoDB or R2.
 * Only on `npm run dev`: a deployed server has no Python pipeline to run.
 */
export default async function AdminAiPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const { isAdmin } = await getAdminUser();
  if (!isAdmin) redirect("/admin");
  const { job } = await searchParams;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Basecamp AI (lokal)"
        description={
          <>
            Uji AI pada rekaman lapangan: tempel link live YouTube penuh, AI men-scan dan memotongnya per match, kamu review potongannya,
            lalu tiap match dianalisis (tracking, pukulan, statistik). Semua jalan di komputer ini; tidak ada yang disimpan ke database atau R2.
          </>
        }
      />
      {AI_LOCAL_STUDIO ? (
        <AiLocalStudio initialJobId={job} />
      ) : (
        <div className="rounded-xl border border-snow/10 p-5 text-sm text-snow/70 max-w-2xl">
          Studio AI hanya tersedia saat website dijalankan lokal dengan <code>npm run dev</code> di komputer yang sudah terpasang pipeline
          Python (lihat <code>poc-ai/README.md</code>). Server online belum punya GPU worker untuk memproses video.
        </div>
      )}
    </div>
  );
}
