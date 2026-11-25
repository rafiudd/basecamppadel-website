"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/lib/actionState";
import { createClient } from "@/lib/supabase/server";
import { financeLineFromForm, guard, str } from "@/lib/server/action";

/** Manual expense/income lines on a class schedule's Keuangan (court rental and coach fee are computed). */

function revalidateClass(classId: string) {
  revalidatePath(`/admin/kelas/${classId}`);
  revalidatePath("/admin/keuangan");
}

export async function addClassTransaction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const scheduleId = str(fd, "schedule_id");
    const line = financeLineFromForm(fd);
    const { data: schedule } = await supabase.from("class_schedules").select("class_id").eq("id", scheduleId).maybeSingle();
    if (!schedule) throw new Error("Jadwal kelas tidak ditemukan.");
    const { error } = await supabase.from("class_schedule_transactions").insert({ schedule_id: scheduleId, class_id: schedule.class_id, ...line });
    if (error) throw new Error(error.message);
    revalidateClass(schedule.class_id);
  });
}

/** "Tandai lunas" / "Batalkan" on a class participant: paid ↔ pending (cancelled/refunded stay as they are). */
export async function setClassParticipantPaid(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const id = str(fd, "participant_id");
    const paid = str(fd, "paid") === "1";
    const { data: p } = await supabase.from("class_participants").select("class_id, payment_status").eq("id", id).maybeSingle();
    if (!p) throw new Error("Peserta tidak ditemukan.");
    if (p.payment_status !== "paid" && p.payment_status !== "pending") throw new Error("Peserta ini sudah dibatalkan atau di-refund.");
    const { error } = await supabase.from("class_participants").update({ payment_status: paid ? "paid" : "pending" }).eq("id", id);
    if (error) throw new Error(error.message);
    revalidateClass(p.class_id);
  });
}

export async function deleteClassTransaction(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const id = str(fd, "id");
    const { data: row } = await supabase.from("class_schedule_transactions").select("class_id").eq("id", id).maybeSingle();
    const { error } = await supabase.from("class_schedule_transactions").delete().eq("id", id);
    if (error) throw new Error(error.message);
    if (row?.class_id) revalidateClass(row.class_id);
  });
}
