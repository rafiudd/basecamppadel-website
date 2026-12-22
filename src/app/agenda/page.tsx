import type { Metadata } from "next";
import { PublicShell } from "@/components/PublicShell";
import { AgendaClient } from "@/components/agenda/AgendaClient";
import { getAgenda } from "@/lib/agenda";
import { todayWib } from "@/lib/calendar";

export const metadata: Metadata = {
  title: "Semua Jadwal — Basecamp Padel",
  description: "Mabar, kompetisi, liga, dan kelas padel di Basecamp Padel dalam satu agenda. Pilih hari, lihat yang cocok, lalu daftar.",
};

interface PageProps {
  searchParams: Promise<{ mulai?: string }>;
}

export default async function AgendaPage({ searchParams }: PageProps) {
  const { mulai } = await searchParams;
  const today = todayWib();
  // ?mulai=YYYY-MM-DD shifts the 7-day window forward; never before today.
  const start = mulai && /^\d{4}-\d{2}-\d{2}$/.test(mulai) && mulai > today ? mulai : today;
  const data = await getAgenda(start, today);

  return (
    <PublicShell>
      <AgendaClient data={data} />
    </PublicShell>
  );
}
