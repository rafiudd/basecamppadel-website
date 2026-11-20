"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { guardResult } from "@/lib/server/action";
import { normalizeWhatsapp } from "@/lib/accountRules";
import { sendKirimdevWhatsAppMessage } from "@/lib/server/kirimdev";
import type { Gender } from "@/lib/database.types";

/** Saves a manually-entered WhatsApp number for a CRM player/lead. */
export async function saveCrmContactAction(input: {
  playerId: string | null;
  reclubUserId: number | null;
  leadId: string | null;
  name: string;
  gender: Gender | null;
  whatsapp: string;
}) {
  return guardResult(async () => {
    await requireAdmin();
    const raw = input.whatsapp.trim();
    const wa = raw ? normalizeWhatsapp(raw) : null;
    if (raw && !wa) {
      throw new Error("Nomor WA tidak valid. Contoh: 0812-3456-7890.");
    }

    const supabase = await createClient();
    const now = new Date().toISOString();

    if (input.playerId) {
      const { error } = await supabase
        .from("players")
        .update({ whatsapp: wa })
        .eq("id", input.playerId);
      if (error) throw new Error(error.message);
    } else if (input.leadId) {
      const { error } = await supabase
        .from("crm_leads")
        .update({ whatsapp: wa, updated_at: now })
        .eq("id", input.leadId);
      if (error) throw new Error(error.message);
    } else if (input.reclubUserId != null) {
      const { data: existing } = await supabase
        .from("crm_leads")
        .select("id")
        .eq("reclub_user_id", input.reclubUserId)
        .maybeSingle();
      if (existing) {
        const { error } = await supabase
          .from("crm_leads")
          .update({ whatsapp: wa, updated_at: now })
          .eq("id", existing.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from("crm_leads").insert({
          id: crypto.randomUUID(),
          reclub_user_id: input.reclubUserId,
          player_id: null,
          name: input.name || `Reclub #${input.reclubUserId}`,
          gender: input.gender,
          whatsapp: wa,
          email: null,
          notes: null,
          created_at: now,
          updated_at: now,
        });
        if (error) throw new Error(error.message);
      }
    } else {
      throw new Error("Target pemain tidak ditemukan.");
    }

    revalidatePath("/admin/crm");
    revalidatePath("/admin/players");
    return { whatsapp: wa };
  });
}

/** Sends a WhatsApp message via Kirimdev and logs it to `crm_activities`. */
export async function sendCrmWhatsAppAction(input: {
  playerId: string | null;
  reclubUserId: number | null;
  whatsapp: string;
  message: string;
}) {
  return guardResult(async () => {
    const user = await requireAdmin();
    const wa = normalizeWhatsapp(input.whatsapp);
    if (!wa) throw new Error("Nomor WhatsApp belum valid atau kosong.");
    const text = input.message.trim();
    if (!text) throw new Error("Pesan WhatsApp tidak boleh kosong.");

    const result = await sendKirimdevWhatsAppMessage({ to: wa, message: text });
    if (!result.success) {
      throw new Error(result.error || "Gagal mengirim pesan WhatsApp via Kirimdev.");
    }

    const supabase = await createClient();
    const actor = user.email?.split("@")[0] ?? "Admin";
    await supabase.from("crm_activities").insert({
      id: crypto.randomUUID(),
      player_id: input.playerId,
      reclub_user_id: input.reclubUserId,
      type: "wa_sent",
      summary: "Dihubungi via WA",
      actor_name: actor,
      meta: { messageId: result.messageId ?? null, to: wa },
      created_at: new Date().toISOString(),
    });

    revalidatePath("/admin/crm");
    return { messageId: result.messageId ?? null };
  });
}

/** Creates a manual lead (+ Tambah lead) in `crm_leads`. */
export async function createManualLeadAction(input: {
  name: string;
  gender: Gender | null;
  whatsapp: string;
  notes?: string;
}) {
  return guardResult(async () => {
    const user = await requireAdmin();
    const name = input.name.trim();
    if (!name) throw new Error("Nama lead wajib diisi.");
    const rawWa = input.whatsapp.trim();
    const wa = rawWa ? normalizeWhatsapp(rawWa) : null;
    if (rawWa && !wa) throw new Error("Nomor WA tidak valid. Contoh: 0812-3456-7890.");

    const supabase = await createClient();
    const now = new Date().toISOString();
    const leadId = crypto.randomUUID();
    const { error } = await supabase.from("crm_leads").insert({
      id: leadId,
      reclub_user_id: null,
      player_id: null,
      name,
      gender: input.gender,
      whatsapp: wa,
      email: null,
      notes: input.notes?.trim() || null,
      created_at: now,
      updated_at: now,
    });
    if (error) throw new Error(error.message);

    if (input.notes?.trim()) {
      await supabase.from("crm_activities").insert({
        id: crypto.randomUUID(),
        player_id: null,
        reclub_user_id: null,
        type: "note",
        summary: input.notes.trim(),
        actor_name: user.email?.split("@")[0] ?? "Admin",
        meta: { leadId },
        created_at: now,
      });
    }

    revalidatePath("/admin/crm");
    return { leadId };
  });
}

/** Adds a follow-up note to a CRM player's activity history. */
export async function addCrmNoteAction(input: {
  playerId: string | null;
  reclubUserId: number | null;
  summary: string;
}) {
  return guardResult(async () => {
    const user = await requireAdmin();
    const summary = input.summary.trim();
    if (!summary) throw new Error("Catatan tidak boleh kosong.");
    const supabase = await createClient();
    const { error } = await supabase.from("crm_activities").insert({
      id: crypto.randomUUID(),
      player_id: input.playerId,
      reclub_user_id: input.reclubUserId,
      type: "note",
      summary,
      actor_name: user.email?.split("@")[0] ?? "Admin",
      meta: null,
      created_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/admin/crm");
    return { ok: true };
  });
}
