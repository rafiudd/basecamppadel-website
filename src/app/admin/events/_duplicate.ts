import type { CompEvent } from "@/lib/database.types";
import { normalizePrep } from "@/lib/eventPrep";
import { MABAR_FORMAT_LABEL } from "@/lib/eventFormats";
import type { DuplicateInfo } from "@/lib/eventDuplicate";
import type { Supa } from "./_shared";
import { getParticipantCount } from "./_event";

/** What the Duplikat dialog lists under "Ikut disalin" (names and counts from the source event). */
export async function loadDuplicateInfo(supabase: Supa, event: CompEvent): Promise<DuplicateInfo> {
  const prep = normalizePrep(event.prep);
  const [{ data: coach }, { data: preset }, { data: expenses }, participantCount] = await Promise.all([
    prep.coach_id ? supabase.from("coaches").select("name").eq("id", prep.coach_id).maybeSingle() : Promise.resolve({ data: null }),
    event.point_preset_id ? supabase.from("point_presets").select("name").eq("id", event.point_preset_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("event_transactions").select("label").eq("event_id", event.id).eq("type", "expense").order("created_at"),
    getParticipantCount(supabase, event),
  ]);
  return {
    formatLabel: event.type === "mabar" ? (event.mabar_format ? MABAR_FORMAT_LABEL[event.mabar_format] : "Mabar") : `Kompetisi · ${event.num_teams} tim`,
    presetName: preset?.name ?? null,
    coachName: prep.coach_id ? (coach?.name ?? "Coach") : null,
    itemCount: prep.items.length,
    expenseLabels: (expenses ?? []).map((e) => e.label),
    participantCount,
  };
}
