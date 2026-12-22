"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { BPS } from "@/content/bps2027";
import { editionByKey, quotaKey } from "@/lib/bps";
import { getQuotaCounts, getRegistration, HOLDS_SLOT, updateRegistrationStatus, type BpsStatus } from "@/lib/server/bps";

const STATUSES: BpsStatus[] = ["pending", "verified", "rejected"];

export async function setBpsStatus(id: string, status: BpsStatus, note: string): Promise<{ error?: string }> {
  try {
    await requireAdmin();
  } catch {
    return { error: "Tidak punya akses admin." };
  }
  if (!STATUSES.includes(status)) return { error: "Status tidak dikenal." };
  const reg = await getRegistration(String(id));
  if (!reg) return { error: "Pendaftaran tidak ditemukan." };

  // Taking a rejected pair back would add a slot again: refuse when that edition is already full.
  if (!HOLDS_SLOT.includes(reg.status) && HOLDS_SLOT.includes(status)) {
    const counts = await getQuotaCounts();
    const full = reg.editions.find((k) => (counts[quotaKey(k, reg.category)] ?? 0) >= (editionByKey(k)?.quota ?? 0));
    if (full) return { error: `${editionByKey(full)?.label ?? full} sudah penuh untuk kategori ini.` };
  }

  await updateRegistrationStatus(reg._id, status, String(note ?? "").slice(0, 300));
  revalidatePath("/admin/bps");
  revalidatePath(BPS.path);
  return {};
}
