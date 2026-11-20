"use server";

import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/lib/actionState";
import { createClient } from "@/lib/supabase/server";
import { sendKirimdevWhatsAppMessage } from "@/lib/server/kirimdev";
import { formatSessionDay } from "@/lib/format";
import { coachConfirmMessage, normalizePrep } from "@/lib/eventPrep";
import { guard, revalidateEvent, str, type Supa } from "./_shared";
import { readPostedPrep } from "./_prep";

/** Persiapan tab of an event: save the whole prep, and WhatsApp the coach for confirmation. */

export async function saveEventPrep(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase: Supa = await createClient();
    const eventId = str(fd, "event_id");
    const prep = await readPostedPrep(supabase, fd, eventId);
    const { error } = await supabase.from("events").update({ prep }).eq("id", eventId);
    if (error) throw new Error(error.message);
    revalidateEvent(eventId);
  });
}

export async function sendCoachConfirmation(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase: Supa = await createClient();
    const eventId = str(fd, "event_id");
    const { data: event } = await supabase
      .from("events")
      .select("id, title, event_date, start_time, duration_hours, venue_id, prep")
      .eq("id", eventId)
      .maybeSingle();
    if (!event) throw new Error("Event tidak ditemukan.");
    const prep = normalizePrep(event.prep);
    if (!prep.coach_id) throw new Error("Silakan pilih dan simpan data coach terlebih dahulu.");

    const [{ data: coach }, { data: venue }] = await Promise.all([
      supabase.from("coaches").select("name, whatsapp").eq("id", prep.coach_id).maybeSingle(),
      event.venue_id ? supabase.from("venues").select("name").eq("id", event.venue_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    if (!coach) throw new Error("Data coach tidak ditemukan.");
    if (!coach.whatsapp?.trim()) throw new Error(`Nomor WhatsApp untuk coach ${coach.name} belum diisi di data coach.`);

    const result = await sendKirimdevWhatsAppMessage({
      to: coach.whatsapp,
      message: coachConfirmMessage({
        coachName: coach.name,
        title: event.title,
        day: event.event_date ? formatSessionDay(event.event_date) : null,
        time: event.start_time?.slice(0, 5) ?? null,
        durationHours: event.duration_hours || 2,
        venue: venue?.name ?? null,
      }),
      previewUrl: false,
    });
    if (!result.success) throw new Error(result.error || "Gagal mengirim pesan WhatsApp ke coach.");

    const { error } = await supabase
      .from("events")
      .update({ prep: { ...prep, coach_sent_at: new Date().toISOString() } })
      .eq("id", eventId);
    if (error) throw new Error(error.message);
    revalidateEvent(eventId);
  });
}

/** Marks the coach confirmation WhatsApp as sent (used by the wa.me direct link). */
export async function markCoachConfirmationSent(eventId: string): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase: Supa = await createClient();
    const { data: event } = await supabase.from("events").select("id, prep").eq("id", eventId).maybeSingle();
    if (!event) throw new Error("Event tidak ditemukan.");
    const prep = normalizePrep(event.prep);
    const { error } = await supabase
      .from("events")
      .update({ prep: { ...prep, coach_sent_at: new Date().toISOString() } })
      .eq("id", eventId);
    if (error) throw new Error(error.message);
    revalidateEvent(eventId);
  });
}
