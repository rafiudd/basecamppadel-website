"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { guardResult } from "@/lib/server/action";
import { syncReclubMeetByCode } from "@/lib/server/reclubSync";
import { sendKirimdevWhatsAppMessage } from "@/lib/server/kirimdev";
import { sendBrevoEmail, isValidEmail } from "@/lib/server/brevo";
import { reclubMeetUrl } from "@/lib/reclub";

/** Links an event to a Reclub meet by code or URL and performs an initial sync. */
export async function linkEventReclubAction(eventId: string, link: string, autoSync = true) {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const res = await syncReclubMeetByCode(supabase, link);
    const now = new Date().toISOString();

    const { error } = await supabase
      .from("events")
      .update({
        reclub_meet_code: res.meet.code,
        reclub_auto_sync: autoSync,
        reclub_last_synced_at: now,
      })
      .eq("id", eventId);
    if (error) throw new Error(error.message);

    revalidatePath(`/admin/events/${eventId}`);
    return {
      code: res.meet.code,
      name: res.meet.name,
      confirmedCount: res.confirmedCount,
      syncedAt: now,
    };
  });
}

/** Unlinks a Reclub meet from an event (archived meet history remains in `reclub_meets`). */
export async function unlinkEventReclubAction(eventId: string) {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const { error } = await supabase
      .from("events")
      .update({
        reclub_meet_code: null,
        reclub_auto_sync: false,
      })
      .eq("id", eventId);
    if (error) throw new Error(error.message);
    revalidatePath(`/admin/events/${eventId}`);
    return { unlinked: true };
  });
}

/** Syncs participants of an event's linked Reclub meet right now ("Sinkron sekarang"). */
export async function syncEventReclubAction(eventId: string) {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const { data: ev, error: evErr } = await supabase
      .from("events")
      .select("id, reclub_meet_code")
      .eq("id", eventId)
      .maybeSingle();
    if (evErr) throw new Error(evErr.message);
    if (!ev?.reclub_meet_code) throw new Error("Event ini belum tertaut ke meet Reclub.");

    const res = await syncReclubMeetByCode(supabase, ev.reclub_meet_code);
    const now = new Date().toISOString();
    await supabase
      .from("events")
      .update({ reclub_last_synced_at: now })
      .eq("id", eventId);

    revalidatePath(`/admin/events/${eventId}`);
    return {
      code: res.meet.code,
      confirmedCount: res.confirmedCount,
      participantCount: res.participantCount,
      syncedAt: now,
    };
  });
}

export type InviteRecipientInput = {
  playerId: string | null;
  reclubUserId: number | null;
  name: string;
  whatsapp: string | null;
  email: string | null;
};

/** Sends event invitations via WhatsApp (Kirimdev) and/or Email (Brevo) and logs results. */
export async function inviteEventParticipantsAction(input: {
  eventId: string;
  channels: ("wa" | "email")[];
  messageTemplate: string;
  recipients: InviteRecipientInput[];
}) {
  return guardResult(async () => {
    const user = await requireAdmin();
    if (!input.channels.length) throw new Error("Pilih minimal satu channel (WhatsApp atau Email).");
    if (!input.recipients.length) throw new Error("Pilih minimal satu pemain.");

    const supabase = await createClient();
    const { data: ev, error: evErr } = await supabase
      .from("events")
      .select("id, title, reclub_meet_code")
      .eq("id", input.eventId)
      .maybeSingle();
    if (evErr || !ev) throw new Error("Event tidak ditemukan.");

    const reclubUrl = ev.reclub_meet_code ? reclubMeetUrl(ev.reclub_meet_code) : null;
    const actor = user.email?.split("@")[0] ?? "Admin";

    let sentCount = 0;
    let failedCount = 0;

    for (const r of input.recipients) {
      let body = input.messageTemplate.replace(/\{nama\}/gi, r.name.split(" ")[0] || r.name);
      if (reclubUrl && !body.includes(reclubUrl)) {
        body = `${body.trim()}\n\nDaftar lewat Reclub: ${reclubUrl}`;
      }

      for (const ch of input.channels) {
        const now = new Date().toISOString();
        if (ch === "wa") {
          const dest = r.whatsapp?.trim() || "";
          const res = dest
            ? await sendKirimdevWhatsAppMessage({ to: dest, message: body })
            : { success: false, error: "Nomor WhatsApp belum diisi." };

          await supabase.from("event_invitations").insert({
            id: crypto.randomUUID(),
            event_id: ev.id,
            player_id: r.playerId,
            reclub_user_id: r.reclubUserId,
            name: r.name,
            channel: "wa",
            destination: dest,
            status: res.success ? "sent" : "failed",
            provider_message_id: res.messageId ?? null,
            error_message: res.success ? null : (res.error ?? "Gagal kirim WA"),
            sent_at: now,
          });

          if (res.success) {
            sentCount++;
            await supabase.from("crm_activities").insert({
              id: crypto.randomUUID(),
              player_id: r.playerId,
              reclub_user_id: r.reclubUserId,
              type: "invited",
              summary: `Diundang ke ${ev.title} (WA)`,
              actor_name: actor,
              meta: { eventId: ev.id, channel: "wa" },
              created_at: now,
            });
          } else {
            failedCount++;
          }
        } else {
          const dest = r.email?.trim() || "";
          const res = isValidEmail(dest)
            ? await sendBrevoEmail({
                to: { email: dest, name: r.name },
                subject: `Undangan ${ev.title} — Basecamp Padel`,
                textContent: body,
              })
            : { success: false, error: "Email belum tersedia atau tidak valid." };

          await supabase.from("event_invitations").insert({
            id: crypto.randomUUID(),
            event_id: ev.id,
            player_id: r.playerId,
            reclub_user_id: r.reclubUserId,
            name: r.name,
            channel: "email",
            destination: dest,
            status: res.success ? "sent" : "failed",
            provider_message_id: res.messageId ?? null,
            error_message: res.success ? null : (res.error ?? "Gagal kirim Email"),
            sent_at: now,
          });

          if (res.success) {
            sentCount++;
            await supabase.from("crm_activities").insert({
              id: crypto.randomUUID(),
              player_id: r.playerId,
              reclub_user_id: r.reclubUserId,
              type: "invited",
              summary: `Diundang ke ${ev.title} (Email)`,
              actor_name: actor,
              meta: { eventId: ev.id, channel: "email" },
              created_at: now,
            });
          } else {
            failedCount++;
          }
        }
      }
    }

    revalidatePath(`/admin/events/${ev.id}`);
    revalidatePath("/admin/crm");
    return { sentCount, failedCount };
  });
}

/** Retries a failed event invitation ("Kirim ulang"). */
export async function resendEventInvitationAction(invitationId: string) {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const { data: inv, error: invErr } = await supabase
      .from("event_invitations")
      .select("*")
      .eq("id", invitationId)
      .maybeSingle();
    if (invErr || !inv) throw new Error("Data undangan tidak ditemukan.");

    const { data: ev } = await supabase
      .from("events")
      .select("id, title, reclub_meet_code")
      .eq("id", inv.event_id)
      .maybeSingle();
    if (!ev) throw new Error("Event tidak ditemukan.");

    const reclubUrl = ev.reclub_meet_code ? reclubMeetUrl(ev.reclub_meet_code) : "";
    const firstName = inv.name.split(" ")[0] || inv.name;
    const body = `Halo ${firstName}!\n\nKamu diundang ke ${ev.title}.${reclubUrl ? `\nDaftar lewat Reclub: ${reclubUrl}` : ""}\n\n— Basecamp Padel`;

    const res =
      inv.channel === "wa"
        ? await sendKirimdevWhatsAppMessage({ to: inv.destination, message: body })
        : await sendBrevoEmail({
            to: { email: inv.destination, name: inv.name },
            subject: `Undangan ${ev.title} — Basecamp Padel`,
            textContent: body,
          });

    const now = new Date().toISOString();
    await supabase
      .from("event_invitations")
      .update({
        status: res.success ? "sent" : "failed",
        provider_message_id: res.messageId ?? null,
        error_message: res.success ? null : (res.error ?? "Gagal kirim ulang"),
        sent_at: now,
      })
      .eq("id", inv.id);

    revalidatePath(`/admin/events/${ev.id}`);
    if (!res.success) {
      throw new Error(res.error || "Gagal mengirim ulang undangan.");
    }
    return { resent: true };
  });
}
