import { unstable_rethrow } from "next/navigation.js";
import type { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/actionState";

/** Building blocks for every admin server action (not actions themselves). */

export type Supa = Awaited<ReturnType<typeof createClient>>;

/** Expected errors are returned (Next hides thrown messages in production); redirects pass through. */
export async function guard(fn: () => Promise<void>): Promise<ActionState> {
  try {
    await fn();
    return null;
  } catch (e) {
    unstable_rethrow(e);
    return { error: e instanceof Error ? friendly(e.message) : String(e) };
  }
}

/** guard() for actions called from code that hand data back: that data, or `{ error }`. */
export async function guardResult<T extends object>(fn: () => Promise<T>): Promise<(T & { error?: undefined }) | { error: string }> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e);
    return { error: e instanceof Error ? friendly(e.message) : String(e) };
  }
}

/** Database constraint names → messages an admin understands. */
const CONSTRAINT_MESSAGES: Record<string, string> = {
  comp_team_players_event_id_player_id_key: "Pemain ini sudah ada di tim lain pada event ini.",
  matches_one_on_air_per_court: "Court ini baru saja di-ON AIR-kan operator lain. Muat ulang lalu coba lagi.",
  players_whatsapp_key: "Nomor WA ini sudah dipakai pemain lain.",
  players_reclub_user_id_key: "Akun Reclub ini sudah tertaut ke pemain lain.",
  profiles_whatsapp_key: "Nomor WA ini sudah dipakai akun lain.",
  profiles_player_id_key: "Data pemain ini sudah tersambung ke akun lain.",
  venues_name_key: "Nama venue ini sudah dipakai.",
  events_slug_key: "Slug event ini sudah dipakai.",
  leagues_slug_key: "Slug liga ini sudah dipakai.",
  classes_slug_key: "Slug kelas ini sudah dipakai.",
  gen_rounds_event_id_round_no_key: "Nomor ronde sudah ada pada event ini.",
  player_awards_event_id_player_id_key: "Penghargaan untuk pemain ini pada event tersebut sudah tercatat.",
};

export function friendly(message: string) {
  const hit = Object.keys(CONSTRAINT_MESSAGES).find((k) => message.includes(k));
  if (hit) return CONSTRAINT_MESSAGES[hit];
  if (message.includes("E11000 duplicate key error")) {
    return "Data dengan nilai unik yang sama sudah ada.";
  }
  return message;
}

// ---------------------------------------------------------------- FormData readers

export const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export const int = (fd: FormData, k: string, def: number) => {
  const v = Number(str(fd, k));
  return Number.isFinite(v) && str(fd, k) !== "" ? Math.round(v) : def;
};

export const intOrNull = (fd: FormData, k: string) => {
  const v = str(fd, k);
  return v === "" ? null : Number(v);
};

/** A manual Keuangan line from the "Tambah" form (event or class schedule). */
export function financeLineFromForm(fd: FormData): { type: "expense" | "income"; label: string; amount: number } {
  const label = str(fd, "label");
  if (!label) throw new Error("Isi nama pengeluaran/pemasukan.");
  return { type: str(fd, "type") === "income" ? "income" : "expense", label, amount: Math.max(0, Number(str(fd, "amount")) || 0) };
}
