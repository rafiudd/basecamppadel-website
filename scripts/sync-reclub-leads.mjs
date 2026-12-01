#!/usr/bin/env node
/**
 * Sync Reclub player CSV prospects into MongoDB `crm_leads` (append-only, never modifies or deletes existing data)
 * and generate a multi-sheet XLSX validation report for manual review.
 *
 * Usage:
 *   node --env-file=.env.local --env-file=.env scripts/sync-reclub-leads.mjs \
 *     --csv /path/to/dim_player_rows.csv \
 *     --out ./reclub_sync_report.xlsx \
 *     [--db PROD] \
 *     [--execute]
 *
 * Without --execute, runs in dry-run mode (read-only DB check + report preview).
 */
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { MongoClient } from "mongodb";
import XLSX from "xlsx";

const args = process.argv.slice(2);
function getArg(name, fallback = null) {
  const idx = args.indexOf(name);
  if (idx === -1) return fallback;
  return args[idx + 1] ?? fallback;
}
const hasFlag = (name) => args.includes(name);

const CSV_PATH = getArg("--csv");
const OUT_XLSX = getArg("--out", path.resolve(process.cwd(), "reclub_sync_report.xlsx"));
const DB_NAME = getArg("--db", process.env.MONGODB_DB_PROD || process.env.MONGODB_DB_NAME || "PROD");
const EXECUTE = hasFlag("--execute");

if (!CSV_PATH || !fs.existsSync(CSV_PATH)) {
  console.error("✗ File CSV tidak ditemukan. Gunakan --csv <path>");
  process.exit(1);
}

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("✗ Env MONGODB_URI belum diset.");
  process.exit(1);
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r") {
        // skip
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const headers = rows[0] || [];
  return rows
    .slice(1)
    .filter((r) => r.length > 1 || (r.length === 1 && r[0] !== ""))
    .map((r) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = r[idx] ?? "";
      });
      return obj;
    });
}

function normalizeName(s) {
  return (s || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanUsername(s) {
  return (s || "").trim().replace(/^@+/, "");
}

function cleanGender(s) {
  const v = (s || "").trim().toUpperCase();
  if (v === "M" || v === "F") return v;
  return null;
}

function cleanPhotoUrl(url) {
  const u = (url || "").trim();
  if (!u) return null;
  if (u.includes("assets.reclub.co/user-avatars/")) return u;
  return null;
}

const ADMIN_OR_CLUB_REGEX =
  /\b(admin|host|club|padel\s*club|official|cs\s+|mimin|committee|komunitas|community|court|arena|venue)\b/i;

function autoFitSheet(ws, rows, minWidth = 10, maxWidth = 48) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  ws["!cols"] = headers.map((h) => {
    let maxLen = h.length;
    for (const r of rows) {
      const val = r[h] == null ? "" : String(r[h]);
      if (val.length > maxLen) maxLen = val.length;
    }
    return { wch: Math.min(maxWidth, Math.max(minWidth, maxLen + 2)) };
  });
  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
  ws["!autofilter"] = { ref: XLSX.utils.encode_range(range) };
}

async function main() {
  const csvRows = parseCSV(fs.readFileSync(CSV_PATH, "utf8"));
  const client = new MongoClient(MONGODB_URI);
  await client.connect();

  try {
    const db = client.db(DB_NAME);
    const playersCol = db.collection("players");
    const leadsCol = db.collection("crm_leads");
    const meetPartsCol = db.collection("reclub_meet_participants");

    const [dbPlayers, dbLeads, dbMeetParts] = await Promise.all([
      playersCol.find({}).toArray(),
      leadsCol.find({}).toArray(),
      meetPartsCol.find({}).project({ reclub_user_id: 1 }).toArray(),
    ]);

    const playersCountBefore = dbPlayers.length;
    const leadsCountBefore = dbLeads.length;

    const playerByReclubId = new Map();
    const playersByNormName = new Map();
    for (const p of dbPlayers) {
      if (p.reclub_user_id != null) {
        playerByReclubId.set(Number(p.reclub_user_id), p);
      }
      const namesToIndex = [p.name, p.reclub_name].map(normalizeName).filter(Boolean);
      for (const nn of new Set(namesToIndex)) {
        if (!playersByNormName.has(nn)) playersByNormName.set(nn, []);
        playersByNormName.get(nn).push(p);
      }
    }

    const existingLeadReclubIds = new Set(
      dbLeads.filter((l) => l.reclub_user_id != null).map((l) => Number(l.reclub_user_id))
    );
    const meetParticipantIds = new Set(
      dbMeetParts.filter((m) => m.reclub_user_id != null).map((m) => Number(m.reclub_user_id))
    );

    const toInsertDocs = [];
    const insertedReportRows = [];
    const duplicateNameRows = [];
    const alreadyInDbRows = [];
    const skipNonPurwokertoRows = [];
    const skipDirtyRows = [];
    const seenCsvIds = new Set();

    const now = new Date().toISOString();

    for (const r of csvRows) {
      const uid = Number(r.user_id);
      if (!Number.isFinite(uid) || uid <= 0 || seenCsvIds.has(uid)) continue;
      seenCsvIds.add(uid);

      const rawName = (r.name || "").trim();
      const username = cleanUsername(r.username);
      const gender = cleanGender(r.gender);
      const photoUrl = cleanPhotoUrl(r.image_url);

      let comms = [];
      try {
        comms = r.community_ids ? JSON.parse(r.community_ids) : [];
      } catch {
        comms = [];
      }

      // 1. Filter Purwokerto (community_id = 443)
      if (!Array.isArray(comms) || !comms.includes(443)) {
        skipNonPurwokertoRows.push({
          reclub_user_id: uid,
          reclub_username: username || "-",
          nama_csv: rawName,
          gender_csv: r.gender || "-",
          community_ids: r.community_ids || "[]",
          alasan_skip: comms.length === 0 ? "community_ids_kosong" : "non_purwokerto",
        });
        continue;
      }

      // 2. Filter dirty accounts (no username, PrivateAppleUser, admin/host/club/toko)
      if (!username) {
        skipDirtyRows.push({
          reclub_user_id: uid,
          reclub_username: "-",
          nama_csv: rawName,
          gender_csv: r.gender || "-",
          alasan_skip: "tanpa_username",
        });
        continue;
      }
      if (/privateappleuser/i.test(rawName) || /privateappleuser/i.test(username)) {
        skipDirtyRows.push({
          reclub_user_id: uid,
          reclub_username: `@${username}`,
          nama_csv: rawName,
          gender_csv: r.gender || "-",
          alasan_skip: "private_apple_user",
        });
        continue;
      }
      if (ADMIN_OR_CLUB_REGEX.test(rawName)) {
        skipDirtyRows.push({
          reclub_user_id: uid,
          reclub_username: `@${username}`,
          nama_csv: rawName,
          gender_csv: r.gender || "-",
          alasan_skip: "akun_admin_host_atau_klub",
        });
        continue;
      }

      // 3. Skip if already linked in `players`
      const existingPlayer = playerByReclubId.get(uid);
      if (existingPlayer) {
        const diffs = [];
        if (existingPlayer.reclub_name && rawName && existingPlayer.reclub_name !== rawName) {
          diffs.push(`reclub_name: DB="${existingPlayer.reclub_name}" vs CSV="${rawName}"`);
        }
        if (existingPlayer.reclub_username && username && existingPlayer.reclub_username !== username) {
          diffs.push(`username: DB="@${existingPlayer.reclub_username}" vs CSV="@${username}"`);
        }
        if (gender && existingPlayer.gender && existingPlayer.gender !== gender) {
          diffs.push(`gender: DB="${existingPlayer.gender}" vs CSV="${gender}"`);
        }
        alreadyInDbRows.push({
          reclub_user_id: uid,
          reclub_username_csv: `@${username}`,
          nama_csv: rawName,
          gender_csv: r.gender || "-",
          db_player_id: existingPlayer.id,
          db_name: existingPlayer.name,
          db_reclub_name: existingPlayer.reclub_name || "-",
          db_reclub_username: existingPlayer.reclub_username ? `@${existingPlayer.reclub_username}` : "-",
          db_gender: existingPlayer.gender || "-",
          db_level: existingPlayer.level || "-",
          sumber_duplikat: "players (reclub_user_id)",
          catatan_perbedaan: diffs.length ? diffs.join(" | ") : "Cocok",
        });
        continue;
      }

      // 4. Skip if already in `crm_leads` or `reclub_meet_participants`
      if (existingLeadReclubIds.has(uid) || meetParticipantIds.has(uid)) {
        alreadyInDbRows.push({
          reclub_user_id: uid,
          reclub_username_csv: `@${username}`,
          nama_csv: rawName,
          gender_csv: r.gender || "-",
          db_player_id: "-",
          db_name: "-",
          db_reclub_name: "-",
          db_reclub_username: "-",
          db_gender: "-",
          db_level: "-",
          sumber_duplikat: existingLeadReclubIds.has(uid) ? "crm_leads" : "reclub_meet_participants",
          catatan_perbedaan: "Sudah ada di DB",
        });
        continue;
      }

      // 5. Skip for manual validation if normalized name matches existing DB player
      const norm = normalizeName(rawName);
      const matchedPlayers = norm ? playersByNormName.get(norm) || [] : [];
      if (matchedPlayers.length > 0) {
        duplicateNameRows.push({
          reclub_user_id: uid,
          reclub_username: `@${username}`,
          nama_csv: rawName,
          gender_csv: r.gender || "-",
          jumlah_kandidat_db: matchedPlayers.length,
          db_player_names: matchedPlayers.map((p) => p.name).join(" | "),
          db_player_genders: matchedPlayers.map((p) => p.gender || "-").join(" | "),
          db_player_levels: matchedPlayers.map((p) => p.level || "-").join(" | "),
          db_sudah_punya_reclub_id: matchedPlayers.map((p) => (p.reclub_user_id != null ? String(p.reclub_user_id) : "Belum")).join(" | "),
          db_player_ids: matchedPlayers.map((p) => p.id).join(" | "),
          keputusan_lead: "",
          catatan_lead: "",
        });
        continue;
      }

      // 6. Clean Purwokerto prospect ready for `crm_leads`
      const doc = {
        id: crypto.randomUUID(),
        reclub_user_id: uid,
        reclub_username: username,
        player_id: null,
        name: rawName,
        gender,
        photo_url: photoUrl,
        whatsapp: null,
        email: null,
        notes: null,
        source: "reclub_pwt_csv",
        created_at: now,
        updated_at: now,
      };
      toInsertDocs.push(doc);
      insertedReportRows.push({
        crm_lead_id: doc.id,
        reclub_user_id: uid,
        reclub_username: `@${username}`,
        nama: rawName,
        gender: gender || "-",
        punya_foto_asli: photoUrl ? "Ya" : "Tidak",
        source: doc.source,
        status_import: EXECUTE ? "Inserted" : "Dry-Run (Siap Insert)",
      });
    }

    let insertedCount = 0;
    if (EXECUTE && toInsertDocs.length > 0) {
      const res = await leadsCol.insertMany(toInsertDocs, { ordered: false });
      insertedCount = res.insertedCount;
    }

    const [playersCountAfter, leadsCountAfter] = await Promise.all([
      playersCol.countDocuments(),
      leadsCol.countDocuments(),
    ]);

    // Build XLSX workbook
    const wb = XLSX.utils.book_new();

    const summaryRows = [
      { Metrik: "Tanggal Eksekusi", Nilai: now, Keterangan: EXECUTE ? "LIVE INSERT KE PROD" : "DRY-RUN (tidak mengubah DB)" },
      { Metrik: "Database Target", Nilai: `${DB_NAME} -> crm_leads`, Keterangan: "Koleksi `players` TIDAK diubah / TIDAK dihapus" },
      { Metrik: "Snapshot Data CSV", Nilai: "2026-07-06", Keterangan: "Lebih lama dari PROD (Nov 2026), sehingga data existing di-skip" },
      { Metrik: "Total Baris CSV Diproses", Nilai: csvRows.length, Keterangan: "dim_player_rows.csv (user_id unik)" },
      { Metrik: "Berhasil Di-insert ke crm_leads", Nilai: EXECUTE ? insertedCount : toInsertDocs.length, Keterangan: "Prospek bersih Purwokerto (community_id 443) siap FU via Reclub" },
      { Metrik: "Skip — Validasi Manual Lead (Duplikat Nama)", Nilai: duplicateNameRows.length, Keterangan: "Lihat sheet `Validasi_Duplikat` (nama sama dengan member BP existing)" },
      { Metrik: "Skip — Sudah Ada di DB (reclub_user_id)", Nilai: alreadyInDbRows.length, Keterangan: "Lihat sheet `Sudah_Ada_di_DB` (sudah ter-link, tidak ditimpa)" },
      { Metrik: "Skip — Non-Purwokerto / Community Kosong", Nilai: skipNonPurwokertoRows.length, Keterangan: "Lihat sheet `Skip_Non_Purwokerto` (arsip untuk campaign mudik/liburan)" },
      { Metrik: "Skip — Akun Kotor (PrivateAppleUser / Admin / Klub)", Nilai: skipDirtyRows.length, Keterangan: "Lihat sheet `Skip_Akun_Kotor`" },
      { Metrik: "Jumlah `players` PROD (Sebelum -> Sesudah)", Nilai: `${playersCountBefore} -> ${playersCountAfter}`, Keterangan: "Dipastikan 0 perubahan pada member BP" },
      { Metrik: "Jumlah `crm_leads` PROD (Sebelum -> Sesudah)", Nilai: `${leadsCountBefore} -> ${leadsCountAfter}`, Keterangan: EXECUTE ? `+${leadsCountAfter - leadsCountBefore} dokumen baru` : "Dry-run" },
    ];

    const addSheet = (name, rows) => {
      const safeRows = rows.length > 0 ? rows : [{ Info: "Tidak ada data" }];
      const ws = XLSX.utils.json_to_sheet(safeRows);
      autoFitSheet(ws, safeRows);
      XLSX.utils.book_append_sheet(wb, ws, name);
    };

    addSheet("Ringkasan", summaryRows);
    addSheet("Validasi_Duplikat", duplicateNameRows);
    addSheet("Sudah_Ada_di_DB", alreadyInDbRows);
    addSheet("Inserted_Prospek", insertedReportRows);
    addSheet("Skip_Non_Purwokerto", skipNonPurwokertoRows);
    addSheet("Skip_Akun_Kotor", skipDirtyRows);

    XLSX.writeFile(wb, OUT_XLSX);

    console.log(JSON.stringify({
      mode: EXECUTE ? "EXECUTE" : "DRY_RUN",
      db: DB_NAME,
      csvTotal: csvRows.length,
      inserted: EXECUTE ? insertedCount : toInsertDocs.length,
      skipDuplicateName: duplicateNameRows.length,
      skipAlreadyInDb: alreadyInDbRows.length,
      skipNonPurwokerto: skipNonPurwokertoRows.length,
      skipDirty: skipDirtyRows.length,
      playersBefore: playersCountBefore,
      playersAfter: playersCountAfter,
      leadsBefore: leadsCountBefore,
      leadsAfter: leadsCountAfter,
      xlsxPath: OUT_XLSX,
    }, null, 2));
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("✗ Error:", err);
  process.exit(1);
});
