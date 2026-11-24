"use server";

import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/lib/actionState";
import { guard, str, type Supa } from "./_shared";
import { financeLineFromForm } from "@/lib/server/action";
import { revalidateEvent } from "./_shared";
import { createClient } from "@/lib/supabase/server";
import { isPaymentMethod } from "@/lib/eventFinance";

/** Manual expense/income line items on an event's Keuangan tab (the court-rental and registration
 *  lines are computed on the fly in KeuanganTab, not stored here — see src/lib/venuePricing.ts). */

export async function addEventTransaction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase: Supa = await createClient();
    const eventId = str(fd, "event_id");
    const line = financeLineFromForm(fd);
    const { error } = await supabase.from("event_transactions").insert({ event_id: eventId, ...line });
    if (error) throw new Error(error.message);
    revalidateEvent(eventId);
  });
}

/** "Tandai lunas": records the payer's payment at the event's current price (replacing any earlier one). */
export async function markPayerPaid(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase: Supa = await createClient();
    const eventId = str(fd, "event_id");
    const method = str(fd, "method");
    if (!isPaymentMethod(method)) throw new Error("Pilih metode pembayaran.");
    const payer = {
      player_id: str(fd, "player_id") || null,
      reclub_user_id: Number(str(fd, "reclub_user_id")) || null,
      team_id: str(fd, "team_id") || null,
    };
    if (!payer.player_id && !payer.reclub_user_id && !payer.team_id) throw new Error("Peserta tidak dikenali.");
    const { data: event } = await supabase.from("events").select("price_amount").eq("id", eventId).maybeSingle();
    if (!event) throw new Error("Event tidak ditemukan.");

    await deletePayerPayments(supabase, eventId, payer);
    const { error } = await supabase.from("event_payments").insert({
      event_id: eventId,
      ...payer,
      name: str(fd, "name") || "Peserta",
      amount: Number(event.price_amount) || 0,
      method,
      paid_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    revalidateEvent(eventId);
  });
}

/** "Batalkan": back to not paid. */
export async function cancelPayment(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase: Supa = await createClient();
    const id = str(fd, "id");
    const { data: row } = await supabase.from("event_payments").select("event_id").eq("id", id).maybeSingle();
    const { error } = await supabase.from("event_payments").delete().eq("id", id);
    if (error) throw new Error(error.message);
    if (row?.event_id) revalidateEvent(row.event_id);
  });
}

/** A payer's earlier payments on the event, by each id it has (one payer = one payment). */
async function deletePayerPayments(supabase: Supa, eventId: string, payer: { player_id: string | null; reclub_user_id: number | null; team_id: string | null }) {
  const of = () => supabase.from("event_payments").delete().eq("event_id", eventId);
  const results = await Promise.all([
    payer.team_id ? of().eq("team_id", payer.team_id) : null,
    payer.player_id ? of().eq("player_id", payer.player_id) : null,
    payer.reclub_user_id ? of().eq("reclub_user_id", payer.reclub_user_id) : null,
  ]);
  const failed = results.find((r) => r?.error);
  if (failed?.error) throw new Error(failed.error.message);
}

export async function deleteEventTransaction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase: Supa = await createClient();
    const id = str(fd, "id");
    const { data: row } = await supabase.from("event_transactions").select("event_id").eq("id", id).maybeSingle();
    const { error } = await supabase.from("event_transactions").delete().eq("id", id);
    if (error) throw new Error(error.message);
    if (row?.event_id) revalidateEvent(row.event_id);
  });
}
