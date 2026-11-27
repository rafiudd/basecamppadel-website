// Run: npm test  (node --test with TypeScript type stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { accountStep, formatWhatsapp, isAdminPath, normalizeWhatsapp, safeNext, stepPath } from "../src/lib/accountRules.ts";

test("normalizeWhatsapp: common Indonesian spellings become 628…", () => {
  assert.equal(normalizeWhatsapp("0812-3456-7890"), "6281234567890");
  assert.equal(normalizeWhatsapp("+62 812 3456 7890"), "6281234567890");
  assert.equal(normalizeWhatsapp("6281234567890"), "6281234567890");
  assert.equal(normalizeWhatsapp("81234567890"), "6281234567890");
  assert.equal(normalizeWhatsapp("(0812) 345.678"), "62812345678");
});

test("normalizeWhatsapp: rejects non-mobile, too short/long, letters", () => {
  assert.equal(normalizeWhatsapp(""), null);
  assert.equal(normalizeWhatsapp("021-555-1234"), null);
  assert.equal(normalizeWhatsapp("0812"), null);
  assert.equal(normalizeWhatsapp("081234567890123"), null);
  assert.equal(normalizeWhatsapp("0812abc4567"), null);
  assert.equal(normalizeWhatsapp("+1 415 555 0100"), null);
});

test("formatWhatsapp: stored number back to local spelling", () => {
  assert.equal(formatWhatsapp("6281234567890"), "0812-3456-7890");
});

test("safeNext: only same-site paths", () => {
  assert.equal(safeNext("/jadwal/abc?x=1"), "/jadwal/abc?x=1");
  assert.equal(safeNext(null), "/akun");
  assert.equal(safeNext("//evil.com"), "/akun");
  assert.equal(safeNext("/\\evil.com"), "/akun");
  assert.equal(safeNext("https://evil.com", "/"), "/");
});

test("accountStep", () => {
  assert.equal(accountStep(null), "profile");
  assert.equal(accountStep({ player_id: null, claim_player_id: null }), "choose");
  assert.equal(accountStep({ player_id: "p1", claim_player_id: null }), "ready");
  assert.equal(accountStep({ player_id: null, claim_player_id: "p2" }), "ready");
});

test("stepPath: sign in, fill the profile, answer \"Ini saya?\", then the destination", () => {
  assert.equal(stepPath(null, "/akun"), "/masuk?next=%2Fakun");
  assert.equal(stepPath("profile", "/jadwal/x"), "/akun/lengkapi?next=%2Fjadwal%2Fx");
  assert.equal(stepPath("choose", "/akun"), "/akun/sambungkan?next=%2Fakun");
  assert.equal(stepPath("ready", "/jadwal/x"), "/jadwal/x");
});

test("normalizeInstagram: @handle, bare handle, or profile link", async () => {
  const { normalizeInstagram } = await import("../src/lib/accountRules.ts");
  assert.equal(normalizeInstagram("@nadia.putri"), "nadia.putri");
  assert.equal(normalizeInstagram(" nadia_p "), "nadia_p");
  assert.equal(normalizeInstagram("https://www.instagram.com/basecamppadel.id/?hl=id"), "basecamppadel.id");
  assert.equal(normalizeInstagram(""), "");
  assert.equal(normalizeInstagram("nadia putri"), null);
  assert.equal(normalizeInstagram("@" + "a".repeat(31)), null);
});

test("googleIdentity: name and https picture from user_metadata", async () => {
  const { googleIdentity, largeGoogleAvatar } = await import("../src/lib/accountRules.ts");
  assert.deepEqual(googleIdentity({ full_name: "AGIL01", avatar_url: "https://lh3.googleusercontent.com/a/x=s96-c" }), {
    name: "AGIL01",
    avatarUrl: "https://lh3.googleusercontent.com/a/x=s96-c",
  });
  assert.deepEqual(googleIdentity({ name: "Nadia", picture: "https://lh3.googleusercontent.com/a/y" }), { name: "Nadia", avatarUrl: "https://lh3.googleusercontent.com/a/y" });
  assert.deepEqual(googleIdentity({ avatar_url: "javascript:alert(1)" }), { name: "", avatarUrl: null });
  assert.deepEqual(googleIdentity(undefined), { name: "", avatarUrl: null });
  assert.equal(largeGoogleAvatar("https://lh3.googleusercontent.com/a/x=s96-c"), "https://lh3.googleusercontent.com/a/x=s512-c");
  assert.equal(largeGoogleAvatar("https://lh3.googleusercontent.com/a/y"), "https://lh3.googleusercontent.com/a/y");
});

test("profilePhoto: saved photo, then chosen-none, then the Google picture", async () => {
  const { profilePhoto } = await import("../src/lib/accountRules.ts");
  const g = "https://lh3.googleusercontent.com/a/x";
  assert.equal(profilePhoto({ photo_url: "https://x.supabase.co/a.jpg", photo_source: "upload" }, g), "https://x.supabase.co/a.jpg");
  assert.equal(profilePhoto({ photo_url: null, photo_source: "none" }, g), null);
  assert.equal(profilePhoto({ photo_url: null, photo_source: null }, g), g);
  assert.equal(profilePhoto({ photo_url: null }, null), null);
});

test("akun: admin ke /admin/events, coach ke /admin/coaching, pemain ke /akun", async () => {
  const { accountHome } = await import("../src/lib/accountRules.ts");
  assert.equal(accountHome("admin"), "/admin/events");
  assert.equal(accountHome("coach"), "/admin/coaching");
  assert.equal(accountHome(null), "/akun");
  assert.equal(accountHome(undefined), "/akun");
});

test("staffRole: role dari admin_users, null kalau tidak dikenal atau dinonaktifkan", async () => {
  const { staffRole, accountHome } = await import("../src/lib/accountRules.ts");
  assert.equal(accountHome("scorekeeper"), "/admin/live");
  assert.equal(staffRole({ role: "admin" }), "admin");
  assert.equal(staffRole({ role: "coach", active: true }), "coach");
  assert.equal(staffRole({ role: "scorekeeper", active: true }), "scorekeeper");
  assert.equal(staffRole({ role: "scorekeeper", active: false }), null);
  assert.equal(staffRole({ role: "authenticated" }), null);
  assert.equal(staffRole(null), null);
  assert.equal(staffRole(undefined), null);
});

test("canOpenAdminPath: coach hanya coaching, score keeper hanya live, admin semua", async () => {
  const { canOpenAdminPath } = await import("../src/lib/accountRules.ts");
  assert.ok(canOpenAdminPath("admin", "/admin/users/coach"));
  assert.ok(canOpenAdminPath("coach", "/admin/coaching"));
  assert.ok(canOpenAdminPath("coach", "/admin/coaching/rapor/1"));
  assert.ok(!canOpenAdminPath("coach", "/admin/kelas"));
  assert.ok(!canOpenAdminPath("coach", "/admin/coachingx"));
  assert.ok(canOpenAdminPath("scorekeeper", "/admin/live/quick"));
  assert.ok(!canOpenAdminPath("scorekeeper", "/admin/events/1"));
  assert.ok(!canOpenAdminPath("scorekeeper", "/admin/users/scorekeeper"));
});

test("isAdminPath: /admin and below only", () => {
  assert.equal(isAdminPath("/admin"), true);
  assert.equal(isAdminPath("/admin/events/abc"), true);
  assert.equal(isAdminPath("/administrasi"), false);
  assert.equal(isAdminPath("/"), false);
});
