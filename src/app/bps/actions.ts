"use server";

import { revalidatePath } from "next/cache";
import { BPS, type BpsCategoryKey, type BpsEditionKey } from "@/content/bps2027";
import {
  cleanJerseyName,
  editionsLabel,
  normalizeInstagram,
  normalizeWhatsapp,
  registrationCode,
  totalFee,
  validateRegistration,
  type BpsErrors,
  type BpsPlayerInput,
  type BpsRegistrationInput,
} from "@/lib/bps";
import { codeExists, findDuplicates, getQuotaCounts, insertRegistration } from "@/lib/server/bps";

export type BpsSubmitState =
  | { ok: false; errors: BpsErrors; message: string }
  | { ok: true; code: string; teamName: string; players: { fullName: string }[]; category: BpsCategoryKey; editions: BpsEditionKey[]; amount: number };

const s = (fd: FormData, k: string, max = 300) => String(fd.get(k) ?? "").slice(0, max);

function readPlayer(fd: FormData, i: number): BpsPlayerInput {
  const k = (f: string) => `p${i}.${f}`;
  const exp = s(fd, k("experience"));
  return {
    fullName: s(fd, k("fullName"), 80).trim(),
    jerseyName: cleanJerseyName(s(fd, k("jerseyName"), 40)).trim(),
    whatsapp: s(fd, k("whatsapp"), 30),
    instagram: s(fd, k("instagram"), 80),
    jerseyModel: s(fd, k("jerseyModel"), 30),
    jerseySize: s(fd, k("jerseySize"), 10),
    level: s(fd, k("level"), 30),
    experience: exp === "yes" || exp === "no" ? exp : "",
    experienceDetail: s(fd, k("experienceDetail"), 400).trim(),
    member: fd.get(k("member")) === "on",
  };
}

const fail = (message: string, errors: BpsErrors = {}): BpsSubmitState => ({ ok: false, errors, message });

export async function submitBpsRegistration(_prev: BpsSubmitState | null, fd: FormData): Promise<BpsSubmitState> {
  // Honeypot: a hidden field people never fill in.
  if (s(fd, "website")) return fail("Pendaftaran gagal. Coba lagi.");

  const known = new Set(BPS.editions.map((e) => e.key));
  const input: BpsRegistrationInput = {
    editions: [...new Set(fd.getAll("editions").map(String))].filter((k): k is BpsEditionKey => known.has(k as BpsEditionKey)),
    category: (() => {
      const c = s(fd, "category");
      return c === "men" || c === "women" ? c : "";
    })(),
    teamName: s(fd, "teamName", 60).trim(),
    players: [readPlayer(fd, 0), readPlayer(fd, 1)],
    agree: fd.get("agree") === "on",
  };

  let counts;
  try {
    counts = await getQuotaCounts();
  } catch {
    return fail("Server sedang sibuk. Coba lagi sebentar lagi.");
  }
  const errors = validateRegistration(input, counts);

  if (Object.keys(errors).length) return fail("Ada isian yang perlu dicek lagi.", errors);

  const category = input.category as BpsCategoryKey;
  const players = input.players.map((p) => ({ ...p, whatsapp: normalizeWhatsapp(p.whatsapp), instagram: normalizeInstagram(p.instagram) }));

  const dups = await findDuplicates(category, input.editions, players.map((p) => p.whatsapp));
  if (dups.length) {
    const i = players.findIndex((p) => p.whatsapp === dups[0].whatsapp);
    return fail("Nomor ini sudah terdaftar.", {
      [`p${i}.whatsapp`]: `Sudah terdaftar di ${editionsLabel([...new Set(dups.filter((d) => d.whatsapp === dups[0].whatsapp).map((d) => d.edition))])}. Hubungi panitia kalau mau ubah data.`,
    });
  }

  let code = registrationCode();
  for (let i = 0; i < 5 && (await codeExists(code)); i++) code = registrationCode();

  const amount = totalFee(input.editions.length, players.map((p) => p.member));
  try {
    await insertRegistration(
      {
        code,
        editions: BPS.editions.map((e) => e.key).filter((k) => input.editions.includes(k)),
        category,
        team_name: input.teamName,
        players: players.map((p) => ({
          full_name: p.fullName,
          jersey_name: p.jerseyName,
          whatsapp: p.whatsapp,
          instagram: p.instagram,
          jersey_model: p.jerseyModel,
          jersey_size: p.jerseySize,
          level: p.level,
          tournament_experience: p.experience === "yes",
          tournament_detail: p.experience === "yes" ? p.experienceDetail : "",
          member: p.member,
        })),
        amount,
      },
    );
  } catch {
    return fail("Pendaftaran gagal disimpan. Coba lagi, atau hubungi panitia via WhatsApp.");
  }

  revalidatePath(BPS.path);
  return { ok: true, code, teamName: input.teamName, players: players.map((p) => ({ fullName: p.fullName })), category, editions: input.editions, amount };
}
