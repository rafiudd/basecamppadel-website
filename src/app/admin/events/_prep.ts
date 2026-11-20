import { mergePostedPrep, normalizePrep, toCoachOption, type CoachOption, type EventPrep } from "@/lib/eventPrep";
import { loadStaffNames } from "@/lib/server/staff";
import { str, type Supa } from "./_shared";

/**
 * The `prep` JSON a Persiapan form or the create wizard posts, checked and merged onto what is stored
 * (`eventId` null = a new event). A helper, not an action: it must stay out of "use server" files.
 */
export async function readPostedPrep(supabase: Supa, fd: FormData, eventId: string | null): Promise<EventPrep> {
  let posted: unknown;
  try {
    posted = JSON.parse(str(fd, "prep") || "{}");
  } catch {
    throw new Error("Data persiapan tidak terbaca. Muat ulang halaman lalu coba lagi.");
  }
  const prep = normalizePrep(posted);
  let coachRate = 0;
  if (prep.coach_id) {
    const { data: coach } = await supabase.from("coaches").select("id, rate_per_hour").eq("id", prep.coach_id).maybeSingle();
    if (!coach) throw new Error("Coach yang dipilih tidak ditemukan.");
    coachRate = Number(coach.rate_per_hour) || 0;
  }
  const { data: stored } = eventId
    ? await supabase.from("events").select("prep").eq("id", eventId).maybeSingle()
    : { data: null };
  return mergePostedPrep(prep, stored ? normalizePrep(stored.prep) : null, new Date().toISOString(), coachRate);
}

/**
 * Pick lists for the Persiapan editor: active coaches (plus `keepCoachId`, an inactive coach this event
 * already uses) and the team names for equipment PIC.
 */
export async function loadPrepOptions(supabase: Supa, keepCoachId: string | null): Promise<{ coaches: CoachOption[]; picOptions: string[] }> {
  const [{ data: coaches }, picOptions] = await Promise.all([
    supabase.from("coaches").select("id, name, whatsapp, active, rate_per_hour").order("name"),
    loadStaffNames(),
  ]);
  return {
    coaches: (coaches ?? []).filter((c) => c.active !== false || c.id === keepCoachId).map(toCoachOption),
    picOptions,
  };
}
