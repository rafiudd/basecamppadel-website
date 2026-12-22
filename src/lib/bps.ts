/**
 * Basecamp Padel Series 2027: rules shared by the landing page, the registration form (browser) and
 * the server action. No framework imports, so `npm test` runs it directly.
 */
import { BPS, type BpsCategoryKey, type BpsEdition, type BpsEditionKey } from "../content/bps2027.ts";

export type BpsPlayerInput = {
  fullName: string;
  jerseyName: string;
  whatsapp: string;
  instagram: string;
  jerseyModel: string;
  jerseySize: string;
  level: string;
  experience: "yes" | "no" | "";
  experienceDetail: string;
  /** Claims the member price (played 3x+ at Basecamp); the committee checks it when verifying. */
  member: boolean;
};

export type BpsRegistrationInput = {
  editions: BpsEditionKey[];
  category: BpsCategoryKey | "";
  teamName: string;
  players: [BpsPlayerInput, BpsPlayerInput];
  agree: boolean;
};

/** "edition:category" → pairs already registered (pending + verified). */
export type BpsQuotaCounts = Record<string, number>;
export const quotaKey = (edition: BpsEditionKey, category: BpsCategoryKey) => `${edition}:${category}`;

export type BpsEditionState = "open" | "soon" | "closed" | "full";

export const editionByKey = (key: string): BpsEdition | undefined => BPS.editions.find((e) => e.key === key);

/** Today in WIB as YYYY-MM-DD. */
export const todayWib = (now: Date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now);

/**
 * What a visitor can do with an edition for a category. Without a category (the schedule cards), an
 * edition is "full" only once every category is full.
 */
export function editionState(e: BpsEdition, counts: BpsQuotaCounts, category?: BpsCategoryKey, now: Date = new Date()): BpsEditionState {
  if (e.status === "soon") return "soon";
  if (e.status === "closed") return "closed";
  if (e.closesOn && todayWib(now) > e.closesOn) return "closed";
  if (e.date && todayWib(now) > e.date) return "closed";
  const cats = category ? [category] : BPS.categories.map((c) => c.key);
  if (cats.every((c) => (counts[quotaKey(e.key, c)] ?? 0) >= e.quota)) return "full";
  return "open";
}

/** The edition taking sign-ups right now (first by date), if any. Drives the site-wide BPS promos. */
export const openEdition = (counts: BpsQuotaCounts = {}, now: Date = new Date()) =>
  BPS.editions.find((e) => e.series && editionState(e, counts, undefined, now) === "open");

/** The series is still running: an edition isn't closed and its date is today, later, or not set yet. */
export const bpsSeasonActive = (now: Date = new Date()) =>
  BPS.editions.some((e) => e.status !== "closed" && (!e.date || e.date >= todayWib(now)));

export const EDITION_STATE_LABEL: Record<BpsEditionState, string> = {
  open: "Pendaftaran dibuka",
  soon: "Segera hadir",
  closed: "Pendaftaran ditutup",
  full: "Kuota penuh",
};

/** Per pair, for every edition picked. */
/** Fee for one player per edition: member price for Basecamp members (played 3x+), else the normal price. */
export const personFee = (member = false) => (member ? BPS.fee.memberPerPerson : BPS.fee.perPerson);
/** One pair, one edition. `members` = which of the two players claim the member price. */
export const pairFee = (members: readonly boolean[] = [false, false]) => personFee(members[0]) + personFee(members[1]);
export const totalFee = (editionCount: number, members: readonly boolean[] = [false, false]) => pairFee(members) * editionCount;
export const memberDiscount = () => BPS.fee.perPerson - BPS.fee.memberPerPerson;

export function totalPrizeMoney(): number {
  const cats = BPS.categories.length;
  const seriesEditions = BPS.editions.filter((e) => e.series).length;
  const perEdition = BPS.prizes.perEdition.reduce((s, p) => s + p.amount, 0);
  const bronze = BPS.prizes.bronze.reduce((s, p) => s + p.amount, 0);
  return (perEdition * seriesEditions + BPS.prizes.series.amount + bronze) * cats;
}

/** Jerseys printed over the whole series if every slot fills: 2 players per pair. */
export const totalJerseys = () => BPS.editions.reduce((s, e) => s + e.quota * BPS.categories.length * 2, 0);

/** "Rp37 jt", "Rp1,5 jt", "Rp600rb". */
export function rupiahShort(amount: number): string {
  if (amount >= 1_000_000) return `Rp${(amount / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  if (amount >= 1_000) return `Rp${Math.round(amount / 1_000)}rb`;
  return `Rp${amount}`;
}

export const rupiah = (amount: number) => `Rp${amount.toLocaleString("id-ID")}`;

/** 0812…, +62 812…, 62812… → 62812…; anything that isn't a plausible Indonesian mobile number → "". */
export function normalizeWhatsapp(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("0")) d = `62${d.slice(1)}`;
  else if (d.startsWith("8")) d = `62${d}`;
  return /^628\d{7,12}$/.test(d) ? d : "";
}

/** "@Nama.Akun " → "nama.akun"; "" when it isn't a valid Instagram handle. */
export function normalizeInstagram(raw: string): string {
  const h = raw.trim().replace(/^@+/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "").toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(h) ? h : "";
}

/** Uppercased, letters/digits/spaces/.-' only, max `nameMaxLength`. */
export const cleanJerseyName = (raw: string) =>
  raw.toUpperCase().replace(/[^A-Z0-9 .'-]/g, "").replace(/\s+/g, " ").trimStart();

export const modelsFor = (category: BpsCategoryKey | "") =>
  BPS.jersey.models.filter((m) => !m.womenOnly || category === "women");

/** Levels a player can pick: the union over the picked editions (Bronze day adds Low Bronze/Bronze). */
export function levelsFor(editions: BpsEditionKey[]): string[] {
  const picked = editions.map(editionByKey).filter((e): e is BpsEdition => !!e);
  const from = picked.length ? picked : BPS.editions.filter((e) => e.series);
  return [...new Set(from.flatMap((e) => e.levels))];
}

export type BpsErrors = Record<string, string>;

/**
 * Field errors keyed like the form fields (`editions`, `category`, `p0.fullName`, …). Empty = valid.
 * `counts` guards quota: an edition that is full/closed for the picked category is an error.
 */
export function validateRegistration(input: BpsRegistrationInput, counts: BpsQuotaCounts, now: Date = new Date()): BpsErrors {
  const err: BpsErrors = {};
  const cat = input.category;
  if (cat !== "men" && cat !== "women") err.category = "Pilih kategori.";

  const editions = [...new Set(input.editions)];
  if (!editions.length) err.editions = "Pilih minimal satu edisi.";
  for (const key of editions) {
    const e = editionByKey(key);
    if (!e) {
      err.editions = "Edisi tidak dikenal.";
      break;
    }
    const state = cat === "men" || cat === "women" ? editionState(e, counts, cat, now) : editionState(e, counts, undefined, now);
    if (state !== "open") {
      err.editions = `${e.label}: ${EDITION_STATE_LABEL[state].toLowerCase()}.`;
      break;
    }
  }

  if (input.teamName.length > 40) err.teamName = "Nama tim maksimal 40 karakter.";

  const levels = levelsFor(editions);
  const models = modelsFor(cat);
  input.players.forEach((p, i) => {
    const k = (f: string) => `p${i}.${f}`;
    if (p.fullName.trim().length < 3) err[k("fullName")] = "Isi nama lengkap.";
    else if (p.fullName.length > 60) err[k("fullName")] = "Nama terlalu panjang.";
    const jn = p.jerseyName.trim();
    if (!jn) err[k("jerseyName")] = "Isi nama di jersey.";
    else if (jn.length > BPS.jersey.nameMaxLength) err[k("jerseyName")] = `Maksimal ${BPS.jersey.nameMaxLength} huruf.`;
    else if (jn !== cleanJerseyName(jn).trim()) err[k("jerseyName")] = "Pakai huruf, angka, spasi, titik atau tanda hubung saja.";
    if (!normalizeWhatsapp(p.whatsapp)) err[k("whatsapp")] = "Nomor WhatsApp tidak valid (contoh 0812…).";
    if (!normalizeInstagram(p.instagram)) err[k("instagram")] = "Username Instagram tidak valid.";
    if (!models.some((m) => m.key === p.jerseyModel)) err[k("jerseyModel")] = "Pilih model jersey.";
    if (!BPS.jersey.sizes.includes(p.jerseySize)) err[k("jerseySize")] = "Pilih ukuran jersey.";
    if (!levels.includes(p.level)) err[k("level")] = "Pilih level.";
    if (p.experience !== "yes" && p.experience !== "no") err[k("experience")] = "Pilih ya atau tidak.";
    else if (p.experience === "yes" && p.experienceDetail.trim().length < 3) err[k("experienceDetail")] = "Sebutkan turnamennya.";
    else if (p.experienceDetail.length > 300) err[k("experienceDetail")] = "Maksimal 300 karakter.";
  });

  const [a, b] = input.players.map((p) => normalizeWhatsapp(p.whatsapp));
  if (a && a === b) err["p1.whatsapp"] = "Nomor WhatsApp pemain 2 sama dengan pemain 1.";

  if (!input.agree) err.agree = "Centang persetujuan dulu.";
  return err;
}

/** The pair's label in messages and the admin list: team name, else "Andi / Budi". */
export const pairLabel = (teamName: string, players: { fullName: string }[]) =>
  teamName.trim() || players.map((p) => p.fullName.trim().split(/\s+/)[0]).join(" / ");

export const editionsLabel = (keys: string[]) =>
  keys.map((k) => editionByKey(k)?.label ?? k).join(", ");

export const categoryLabel = (key: string) => BPS.categories.find((c) => c.key === key)?.label ?? key;

/** wa.me link to the committee, prefilled with the registration summary. */
export function whatsappConfirmUrl(r: { code: string; teamName: string; players: { fullName: string }[]; category: string; editions: string[]; amount: number }): string {
  const lines = [
    `Halo panitia ${BPS.shortName}, saya sudah daftar.`,
    ``,
    `Kode: ${r.code}`,
    `Tim: ${pairLabel(r.teamName, r.players)}`,
    `Pemain: ${r.players.map((p) => p.fullName.trim()).join(" & ")}`,
    `Kategori: ${categoryLabel(r.category)}`,
    `Edisi: ${editionsLabel(r.editions)}`,
    `Biaya: ${rupiah(r.amount)}`,
    ``,
    `Mohon dicek ya, saya transfer setelah disetujui. Terima kasih!`,
  ];
  return `https://wa.me/${BPS.contact.whatsapp}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export const whatsappUrl = (text: string) => `https://wa.me/${BPS.contact.whatsapp}?text=${encodeURIComponent(text)}`;

/** Short code players quote to the committee, e.g. "BPS-7K3Q9". No 0/O/1/I. */
export function registrationCode(random: () => number = Math.random): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let s = "";
  for (let i = 0; i < 5; i++) s += alphabet[Math.floor(random() * alphabet.length)];
  return `BPS-${s}`;
}
