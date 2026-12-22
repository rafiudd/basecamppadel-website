import "server-only";
import { Binary, type Db } from "mongodb";
import { getDb } from "@/lib/mongodb";
import type { BpsCategoryKey, BpsEditionKey } from "@/content/bps2027";
import { quotaKey, type BpsQuotaCounts } from "@/lib/bps";

/**
 * Basecamp Padel Series 2027 registrations (MongoDB).
 * - `bps_registrations`: one row per pair; `editions` lists every edition the pair paid for.
 * - `bps_payment_proofs`: the transfer screenshot, kept out of the public R2 bucket and served only
 *   to admins (/api/admin/bps/proof/[id]).
 * Quota = pending + verified pairs per edition × category; a rejected pair frees its slot.
 */

export const SERIES_KEY = "bps2027";
const REG = "bps_registrations";
const PROOF = "bps_payment_proofs";

export type BpsStatus = "pending" | "verified" | "rejected";
export const HOLDS_SLOT: BpsStatus[] = ["pending", "verified"];

export type BpsPlayerRow = {
  full_name: string;
  jersey_name: string;
  whatsapp: string;
  instagram: string;
  jersey_model: string;
  jersey_size: string;
  level: string;
  tournament_experience: boolean;
  tournament_detail: string;
};

export type BpsRegistrationRow = {
  _id: string;
  id: string;
  series: string;
  code: string;
  editions: BpsEditionKey[];
  category: BpsCategoryKey;
  team_name: string;
  players: BpsPlayerRow[];
  amount: number;
  proof_id: string;
  status: BpsStatus;
  admin_note: string;
  created_at: string;
  updated_at: string;
};

async function db(): Promise<Db> {
  return getDb();
}

export async function getQuotaCounts(): Promise<BpsQuotaCounts> {
  const rows = await (await db())
    .collection(REG)
    .aggregate<{ _id: { e: BpsEditionKey; c: BpsCategoryKey }; n: number }>([
      { $match: { series: SERIES_KEY, status: { $in: HOLDS_SLOT } } },
      { $unwind: "$editions" },
      { $group: { _id: { e: "$editions", c: "$category" }, n: { $sum: 1 } } },
    ])
    .toArray();
  return Object.fromEntries(rows.map((r) => [quotaKey(r._id.e, r._id.c), r.n]));
}

/** Editions (of `editions`) where one of these WhatsApp numbers already holds a slot in this category. */
export async function findDuplicates(category: BpsCategoryKey, editions: BpsEditionKey[], whatsapps: string[]): Promise<{ whatsapp: string; edition: BpsEditionKey }[]> {
  const rows = await (await db())
    .collection<BpsRegistrationRow>(REG)
    .find({ series: SERIES_KEY, category, status: { $in: HOLDS_SLOT }, editions: { $in: editions }, "players.whatsapp": { $in: whatsapps } })
    .project<Pick<BpsRegistrationRow, "editions" | "players">>({ editions: 1, players: 1 })
    .toArray();
  const out: { whatsapp: string; edition: BpsEditionKey }[] = [];
  for (const r of rows)
    for (const p of r.players)
      if (whatsapps.includes(p.whatsapp)) for (const e of r.editions) if (editions.includes(e)) out.push({ whatsapp: p.whatsapp, edition: e });
  return out;
}

export async function codeExists(code: string): Promise<boolean> {
  return !!(await (await db()).collection(REG).findOne({ code }, { projection: { _id: 1 } }));
}

export async function insertRegistration(row: Omit<BpsRegistrationRow, "_id" | "id" | "proof_id" | "created_at" | "updated_at" | "series" | "status" | "admin_note">, proof: { type: string; bytes: Uint8Array }): Promise<BpsRegistrationRow> {
  const d = await db();
  const id = crypto.randomUUID();
  const proofId = crypto.randomUUID();
  const now = new Date().toISOString();
  await d.collection(PROOF).insertOne({ _id: proofId as never, id: proofId, registration_id: id, content_type: proof.type, size: proof.bytes.byteLength, data: new Binary(proof.bytes), created_at: now });
  const doc: BpsRegistrationRow = { ...row, _id: id, id, series: SERIES_KEY, proof_id: proofId, status: "pending", admin_note: "", created_at: now, updated_at: now };
  try {
    await d.collection<BpsRegistrationRow>(REG).insertOne(doc);
  } catch (e) {
    await d.collection(PROOF).deleteOne({ _id: proofId as never });
    throw e;
  }
  return doc;
}

export type BpsFilter = { edition?: string; category?: string; status?: string; q?: string };

export async function listRegistrations(f: BpsFilter = {}): Promise<BpsRegistrationRow[]> {
  const query: Record<string, unknown> = { series: SERIES_KEY };
  if (f.edition) query.editions = f.edition;
  if (f.category) query.category = f.category;
  if (f.status) query.status = f.status;
  if (f.q?.trim()) {
    const rx = new RegExp(f.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ code: rx }, { team_name: rx }, { "players.full_name": rx }, { "players.whatsapp": rx }, { "players.instagram": rx }];
  }
  return (await db()).collection<BpsRegistrationRow>(REG).find(query).sort({ created_at: -1 }).limit(1000).toArray();
}

export async function getRegistration(id: string): Promise<BpsRegistrationRow | null> {
  return (await db()).collection<BpsRegistrationRow>(REG).findOne({ _id: id });
}

export async function updateRegistrationStatus(id: string, status: BpsStatus, note: string): Promise<void> {
  await (await db()).collection<BpsRegistrationRow>(REG).updateOne({ _id: id }, { $set: { status, admin_note: note, updated_at: new Date().toISOString() } });
}

export async function getProof(id: string): Promise<{ type: string; bytes: Uint8Array } | null> {
  const doc = await (await db()).collection(PROOF).findOne({ _id: id as never });
  if (!doc) return null;
  return { type: String(doc.content_type), bytes: (doc.data as Binary).buffer };
}
