// Run: npm test  (node --test with TypeScript type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  editionByKey,
  editionState,
  levelsFor,
  modelsFor,
  normalizeInstagram,
  normalizeWhatsapp,
  quotaKey,
  registrationCode,
  rupiahShort,
  totalFee,
  totalJerseys,
  totalPrizeMoney,
  validateRegistration,
  whatsappConfirmUrl,
} from "../src/lib/bps.ts";

const BEFORE = new Date("2027-01-10T05:00:00Z");

const player = (over = {}) => ({
  fullName: "Andi Pratama",
  jerseyName: "ANDI",
  whatsapp: "0812-3456-7890",
  instagram: "@andi.padel",
  jerseyModel: "short",
  jerseySize: "L",
  level: "Beginner",
  experience: "no",
  experienceDetail: "",
  member: false,
  ...over,
});
const input = (over = {}) => ({
  editions: ["e1"],
  category: "men",
  teamName: "",
  players: [player(), player({ fullName: "Budi Santoso", jerseyName: "BUDI", whatsapp: "081298765432", instagram: "budi" })],
  agree: true,
  ...over,
});

test("angka di brief: total hadiah Rp37 jt dan 448 jersey", () => {
  assert.equal(totalPrizeMoney(), 37_000_000);
  assert.equal(rupiahShort(totalPrizeMoney()), "Rp37 jt");
  assert.equal(totalJerseys(), 448);
});

test("biaya: Rp400.000 per pasangan × jumlah edisi", () => {
  assert.equal(totalFee(1), 400_000);
  assert.equal(totalFee(3), 1_200_000);
  // Basecamp members (played 3x+) pay 175k: one member saves 25k, both save 50k per edition.
  assert.equal(totalFee(1, [true, false]), 375_000);
  assert.equal(totalFee(1, [true, true]), 350_000);
  assert.equal(totalFee(2, [true, true]), 700_000);
});

test("rupiahShort", () => {
  assert.equal(rupiahShort(1_500_000), "Rp1,5 jt");
  assert.equal(rupiahShort(600_000), "Rp600rb");
});

test("nomor WhatsApp dinormalisasi ke 62…", () => {
  assert.equal(normalizeWhatsapp("0812-3456-7890"), "6281234567890");
  assert.equal(normalizeWhatsapp("+62 812 3456 7890"), "6281234567890");
  assert.equal(normalizeWhatsapp("812345678"), "62812345678");
  assert.equal(normalizeWhatsapp("021-123456"), "");
  assert.equal(normalizeWhatsapp("12"), "");
});

test("username Instagram", () => {
  assert.equal(normalizeInstagram("@Andi.Padel"), "andi.padel");
  assert.equal(normalizeInstagram("https://instagram.com/budi_99/"), "budi_99");
  assert.equal(normalizeInstagram("nama dengan spasi"), "");
});

test("status edisi: soon, ditutup H-7, kuota penuh per kategori", () => {
  const e1 = editionByKey("e1");
  assert.equal(editionState(editionByKey("e2"), {}, "men", BEFORE), "soon");
  assert.equal(editionState(e1, {}, "men", BEFORE), "open");
  assert.equal(editionState(e1, {}, "men", new Date("2027-01-25T03:00:00Z")), "closed");
  const full = { [quotaKey("e1", "men")]: 32 };
  assert.equal(editionState(e1, full, "men", BEFORE), "full");
  assert.equal(editionState(e1, full, "women", BEFORE), "open");
  // schedule card (no category): full only when every category is full
  assert.equal(editionState(e1, full, undefined, BEFORE), "open");
  assert.equal(editionState(e1, { ...full, [quotaKey("e1", "women")]: 32 }, undefined, BEFORE), "full");
  // Hari Bronze has its own smaller quota
  assert.equal(editionState({ ...editionByKey("bronze"), status: "open" }, { [quotaKey("bronze", "women")]: 16 }, "women", BEFORE), "full");
});

test("level & model jersey tergantung pilihan", () => {
  assert.deepEqual(levelsFor(["e1"]), ["Beginner", "Upper Beginner"]);
  assert.deepEqual(levelsFor(["bronze"]), ["Low Bronze", "Bronze"]);
  assert.ok(!modelsFor("men").some((m) => m.key === "zip-polo"));
  assert.ok(modelsFor("women").some((m) => m.key === "zip-polo"));
});

test("form valid lolos validasi", () => {
  assert.deepEqual(validateRegistration(input(), {}, BEFORE), {});
  assert.deepEqual(validateRegistration(input({ players: [player({ level: "Upper Beginner" }), player({ whatsapp: "081298765432", level: "Beginner" })] }), {}, BEFORE), {});
  // editions not open yet ("soon" in the content file) can't be picked
  for (const k of ["e2", "e3", "bronze"].filter((k) => editionByKey(k).status !== "open"))
    assert.match(validateRegistration(input({ editions: ["e1", k] }), {}, BEFORE).editions, /segera/);
});

test("form: error per field", () => {
  const err = validateRegistration(
    input({
      editions: [],
      category: "",
      agree: false,
      players: [player({ jerseyName: "NAMA KEPANJANGAN", whatsapp: "123", instagram: "a b", experience: "yes" }), player()],
    }),
    {},
    BEFORE,
  );
  assert.equal(err.editions, "Pilih minimal satu edisi.");
  assert.equal(err.category, "Pilih kategori.");
  assert.equal(err.agree, "Centang persetujuan dulu.");
  assert.match(err["p0.jerseyName"], /Maksimal 12/);
  assert.ok(err["p0.whatsapp"]);
  assert.ok(err["p0.instagram"]);
  assert.equal(err["p0.experienceDetail"], "Sebutkan turnamennya.");
});

test("form: edisi penuh, edisi belum dibuka, nomor WA kembar, polo untuk pria", () => {
  assert.match(validateRegistration(input(), { [quotaKey("e1", "men")]: 32 }, BEFORE).editions, /kuota penuh/);
  assert.match(validateRegistration(input({ editions: ["e2"] }), {}, BEFORE).editions, /segera/);
  assert.ok(validateRegistration(input({ players: [player(), player()] }), {}, BEFORE)["p1.whatsapp"]);
  assert.ok(validateRegistration(input({ players: [player({ jerseyModel: "zip-polo" }), player({ whatsapp: "081298765432" })] }), {}, BEFORE)["p0.jerseyModel"]);
  // Bronze level only when Hari Bronze is picked
  assert.ok(validateRegistration(input({ players: [player({ level: "Bronze" }), player({ whatsapp: "081298765432" })] }), {}, BEFORE)["p0.level"]);
});

test("link konfirmasi WhatsApp berisi kode, tim, kategori, edisi", () => {
  const url = whatsappConfirmUrl({ code: "BPS-ABCDE", teamName: "", players: [{ fullName: "Andi Pratama" }, { fullName: "Budi Santoso" }], category: "men", editions: ["e1", "bronze"], amount: 800_000 });
  assert.ok(url.startsWith("https://wa.me/6285741892603?text="));
  const text = decodeURIComponent(url.split("text=")[1]);
  assert.match(text, /Kode: BPS-ABCDE/);
  assert.match(text, /Tim: Andi \/ Budi/);
  assert.match(text, /Kategori: Men's Doubles/);
  assert.match(text, /Edisi: Edisi 1, Hari Bronze/);
  assert.match(text, /Rp800\.000/);
});

test("kode pendaftaran", () => {
  assert.match(registrationCode(), /^BPS-[2-9A-HJ-NP-Z]{5}$/);
});
