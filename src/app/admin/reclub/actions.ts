"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { guard, guardResult, str } from "@/lib/server/action";
import type { ActionState } from "@/lib/actionState";
import { fetchReclubClubMeets, fetchReclubMeet, importReclubAvatar } from "@/lib/server/reclub";
import { syncReclubClub, syncReclubMeetByCode } from "@/lib/server/reclubSync";
import { matchReclubPlayers, type ReclubMatch, type ReclubParticipant } from "@/lib/reclub";
import type { Gender, Player } from "@/lib/database.types";

/** Reclub participant import for the Buat Event wizard and the coaching session form (admin only). */

/** Basecamp Padel's upcoming Reclub meets, to pick one without pasting a link. */
export async function listReclubMeetsAction() {
  return guardResult(async () => {
    await requireAdmin();
    return { meets: await fetchReclubClubMeets() };
  });
}

export type ReclubImportRow = ReclubParticipant & ReclubMatch;

/** A meet link → the meet, and each participant with the player it matches (linked, by name, or none). */
export async function previewReclubMeetAction(link: string) {
  return guardResult(async () => {
    await requireAdmin();
    const meet = await fetchReclubMeet(link);
    const supabase = await createClient();
    const { data: players, error } = await supabase.from("players").select("id, name, reclub_user_id");
    if (error) throw new Error(error.message);
    const matches = matchReclubPlayers(meet.participants, players ?? []);
    const rows: ReclubImportRow[] = meet.participants.map((p) => ({ ...p, ...(matches.get(p.reclubUserId) ?? { playerId: null, how: "none" }) }));
    // player id → its Reclub user: those players belong to that Reclub account, not to another participant
    const linkedTo: Record<string, number> = Object.fromEntries((players ?? []).filter((p) => p.reclub_user_id != null).map((p) => [p.id, p.reclub_user_id as number]));
    return { meet: { ...meet, participants: undefined }, rows, linkedTo };
  });
}

/** What the admin decided per participant: an existing player, or a new one (gender is required: players are M/F). */
export type ReclubImportChoice = { reclubUserId: number; reclubName?: string; reclubUsername?: string } & (
  | { playerId: string }
  | { create: { name: string; gender: Gender } }
);

/** The Reclub name/username kept with a link (only a label for the admin, so just trimmed and capped). */
const reclubLabel = (c: ReclubImportChoice) => ({
  reclub_name: c.reclubName?.trim().slice(0, 100) || null,
  reclub_username: c.reclubUsername?.trim().slice(0, 100) || null,
});
const NO_RECLUB = { reclub_user_id: null, reclub_name: null, reclub_username: null };

/**
 * Applies the admin's choices: creates the new players and links every chosen player to its Reclub
 * user, so the next import matches them directly. A Reclub user linked to some other player before
 * is moved (the admin just picked the right one). Returns the player id per Reclub user.
 */
export async function confirmReclubImportAction(choices: ReclubImportChoice[]) {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const reclubIds = choices.map((c) => c.reclubUserId);
    if (new Set(reclubIds).size !== reclubIds.length) throw new Error("Satu akun Reclub dipilih dua kali.");
    const picked = choices.flatMap((c) => ("playerId" in c ? [c.playerId] : []));
    if (new Set(picked).size !== picked.length) throw new Error("Satu pemain dipilih untuk dua akun Reclub.");

    const toCreate = choices.flatMap((c) => ("create" in c ? [c] : []));
    for (const c of toCreate) {
      if (!c.create.name.trim()) throw new Error("Nama pemain baru wajib diisi.");
      if (c.create.gender !== "M" && c.create.gender !== "F") throw new Error(`Pilih gender untuk ${c.create.name}.`);
    }

    // a chosen player may already carry another Reclub user: that would silently re-point the old link
    const { data: current, error: currentErr } = picked.length
      ? await supabase.from("players").select("id, name, reclub_user_id, photo_url").in("id", picked)
      : { data: [], error: null };
    if (currentErr) throw new Error(currentErr.message);
    for (const p of current ?? []) {
      const want = choices.find((c) => "playerId" in c && c.playerId === p.id)?.reclubUserId;
      if (p.reclub_user_id != null && p.reclub_user_id !== want) throw new Error(`${p.name} sudah tertaut ke akun Reclub lain.`);
    }

    // an existing player without a photo gets their Reclub picture; a photo they have is never replaced
    const noPhoto = new Set((current ?? []).filter((p) => !p.photo_url).map((p) => p.id));
    const photoFor: Record<string, string | null> = Object.fromEntries(
      await Promise.all(
        choices.flatMap((c) => ("playerId" in c && noPhoto.has(c.playerId) ? [c] : [])).map(async (c) => [c.playerId, await importReclubAvatar(c.reclubUserId)] as const),
      ),
    );

    // free these Reclub users from the players they were linked to before (the chosen ones are
    // linked again right below), so the unique index lets the new links in
    const { error: unlinkErr } = await supabase.from("players").update(NO_RECLUB).in("reclub_user_id", reclubIds);
    if (unlinkErr) throw new Error(unlinkErr.message);

    const playerIds: Record<number, string> = {};
    for (const c of choices) {
      if (!("playerId" in c)) continue;
      const photo = photoFor[c.playerId];
      const { error } = await supabase
        .from("players")
        .update({ reclub_user_id: c.reclubUserId, ...reclubLabel(c), ...(photo ? { photo_url: photo } : {}) })
        .eq("id", c.playerId);
      if (error) throw new Error(error.message);
      playerIds[c.reclubUserId] = c.playerId;
    }
    // the forms add the new players to their own lists, so they come back whole
    let newPlayers: Player[] = [];
    if (toCreate.length) {
      const photos = await Promise.all(toCreate.map((c) => importReclubAvatar(c.reclubUserId)));
      const rows = toCreate.map((c, i) => ({
        id: crypto.randomUUID(),
        name: c.create.name.trim(),
        gender: c.create.gender,
        reclub_user_id: c.reclubUserId,
        ...reclubLabel(c),
        photo_url: photos[i],
      }));
      const { error } = await supabase.from("players").insert(rows);
      if (error) throw new Error(error.message);
      rows.forEach((r) => (playerIds[r.reclub_user_id] = r.id));
      const { data } = await supabase.from("players").select("*").in("id", rows.map((r) => r.id));
      newPlayers = (data ?? []) as Player[];
    }

    revalidatePath("/admin/players");
    return { playerIds, newPlayers };
  });
}

/**
 * Removes a player's Reclub link (set by mistake). The next import matches that Reclub user by
 * name again, and the admin links whoever is right.
 */
export async function unlinkPlayerReclub(_: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    await requireAdmin();
    const playerId = str(fd, "player_id");
    if (!playerId) throw new Error("ID pemain tidak valid.");
    const supabase = await createClient();
    const { error } = await supabase.from("players").update(NO_RECLUB).eq("id", playerId);
    if (error) throw new Error(error.message);
    revalidatePath("/admin/players");
    revalidatePath("/admin/reclub");
  });
}

// ---------------------------------------------------------------- /admin/reclub archive & dedup

/** Syncs all upcoming meets of Basecamp Padel's Reclub club into MongoDB. */
export async function syncReclubClubAction() {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const result = await syncReclubClub(supabase);
    revalidatePath("/admin/reclub");
    return result;
  });
}

/** Backfills a single (past or upcoming) Reclub meet by link or code into the archive. */
export async function backfillReclubMeetAction(link: string) {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const res = await syncReclubMeetByCode(supabase, link);
    revalidatePath("/admin/reclub");
    return {
      code: res.meet.code,
      name: res.meet.name,
      date: res.meet.date,
      participantCount: res.participantCount,
      confirmedCount: res.confirmedCount,
    };
  });
}

/** Links an archived Reclub user to an existing web player ("Orang yang sama"). */
export async function linkReclubToPlayerAction(input: {
  reclubUserId: number;
  playerId: string;
  reclubName?: string;
  reclubUsername?: string;
}) {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const { data: target, error: targetErr } = await supabase
      .from("players")
      .select("id, name, reclub_user_id, photo_url")
      .eq("id", input.playerId)
      .maybeSingle();
    if (targetErr) throw new Error(targetErr.message);
    if (!target) throw new Error("Pemain tidak ditemukan.");
    if (target.reclub_user_id != null && target.reclub_user_id !== input.reclubUserId) {
      throw new Error(`${target.name} sudah tertaut ke akun Reclub lain.`);
    }

    const photo = !target.photo_url ? await importReclubAvatar(input.reclubUserId) : null;

    // Free this Reclub user from any old player before linking
    const { error: unlinkErr } = await supabase
      .from("players")
      .update(NO_RECLUB)
      .eq("reclub_user_id", input.reclubUserId);
    if (unlinkErr) throw new Error(unlinkErr.message);

    const { error: updErr } = await supabase
      .from("players")
      .update({
        reclub_user_id: input.reclubUserId,
        reclub_name: input.reclubName?.trim().slice(0, 100) || null,
        reclub_username: input.reclubUsername?.trim().slice(0, 100) || null,
        ...(photo ? { photo_url: photo } : {}),
      })
      .eq("id", input.playerId);
    if (updErr) throw new Error(updErr.message);

    revalidatePath("/admin/reclub");
    revalidatePath("/admin/players");
    return { linked: true };
  });
}

/** Marks a suggested Reclub–web pair as different people ("Beda orang"). */
export async function dismissReclubMatchAction(reclubUserId: number, playerId: string) {
  return guardResult(async () => {
    await requireAdmin();
    const supabase = await createClient();
    const { error } = await supabase
      .from("reclub_match_dismissals")
      .upsert(
        { reclub_user_id: reclubUserId, player_id: playerId },
        { onConflict: "reclub_user_id, player_id" },
      );
    if (error) throw new Error(error.message);
    revalidatePath("/admin/reclub");
    return { dismissed: true };
  });
}

/**
 * Promotes one or more unlinked Reclub users into `players` ("Jadikan pemain + CRM" / bulk).
 * Skips any Reclub user already linked to a player.
 */
export async function promoteReclubUsersToPlayersAction(
  users: { reclubUserId: number; name: string; username: string; gender: Gender | null }[],
) {
  return guardResult(async () => {
    await requireAdmin();
    if (!users.length) return { createdCount: 0 };
    const supabase = await createClient();

    const ids = [...new Set(users.map((u) => u.reclubUserId))];
    const { data: existing, error: exErr } = await supabase
      .from("players")
      .select("reclub_user_id")
      .in("reclub_user_id", ids);
    if (exErr) throw new Error(exErr.message);
    const alreadyLinked = new Set((existing ?? []).map((p) => p.reclub_user_id));

    const toCreate = users.filter((u) => !alreadyLinked.has(u.reclubUserId));
    if (!toCreate.length) return { createdCount: 0 };

    // Import avatars in small batches so bulk promote stays fast and reliable
    const photos: (string | null)[] = [];
    for (let i = 0; i < toCreate.length; i += 5) {
      const chunk = toCreate.slice(i, i + 5);
      const res = await Promise.all(chunk.map((u) => importReclubAvatar(u.reclubUserId)));
      photos.push(...res);
    }

    const rows = toCreate.map((u, i) => ({
      id: crypto.randomUUID(),
      name: (u.name || `Reclub #${u.reclubUserId}`).trim().slice(0, 100),
      gender: (u.gender === "F" ? "F" : "M") as Gender,
      reclub_user_id: u.reclubUserId,
      reclub_name: u.name?.trim().slice(0, 100) || null,
      reclub_username: u.username?.trim().slice(0, 100) || null,
      photo_url: photos[i] ?? null,
    }));

    const { error: insErr } = await supabase.from("players").insert(rows);
    if (insErr) throw new Error(insErr.message);

    revalidatePath("/admin/reclub");
    revalidatePath("/admin/players");
    return { createdCount: rows.length };
  });
}
