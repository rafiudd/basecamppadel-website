# Basecamp AI: daftar finalisasi

UI Basecamp AI (desain v3) sudah di-slice. Datanya belum ada, dan sebagian tombol belum berfungsi. File ini mendaftar apa saja yang harus disambungkan sebelum fitur ini dinyalakan untuk pengguna.

Data yang belum ada di database/admin (Google Maps venue, harga, TikTok, dll.) ada di [data-gaps-ui.md](data-gaps-ui.md). File ini khusus **fungsi dan integrasi**.

Status: `belum` · `proses` · `selesai`

---

## 1. Cara menyalakan

| Flag | Fungsi |
|---|---|
| `NEXT_PUBLIC_BASECAMP_AI=1` | Menyalakan `/ai`, `/match/[id]`, tab "Rekaman & Analisis" di detail event, dan kartu "Statistik AI" di `/akun`. Menu "Basecamp AI" di navbar, BottomNav, dan footer otomatis pindah dari `/` ke `/ai` (`BASECAMP_AI_HREF` di `src/lib/config.ts`). |
| `NEXT_PUBLIC_ACCOUNT_DEMO=1` | Menyalakan halaman preview dengan data contoh: `/ai-demo`, `/ai-demo/match`, `/ai-demo/hub`, `/akun-demo`. **Matikan di production.** |
| *(tanpa flag)* `npm run dev` | Studio AI lokal `/admin/ai` (menu *Lab → Basecamp AI*, khusus admin): memproses rekaman di komputer sendiri. Hasilnya dibuka di `/ai-demo/match?source=job&job=<id>`. Tidak menulis ke DB/R2; di build production halamannya hanya menampilkan info dan API-nya 404. Setup di [poc-ai/README.md](../poc-ai/README.md#studio-ai-lokal-di-admin-adminai). |

Selama flag mati, semua halaman AI 404 dan tidak ada perubahan yang terlihat oleh pengguna.

## 2. Loader data (wajib, status: `proses` — sudah terhubung ke DB `DEV` untuk PoC)

Tipe kontrak UI berada di `src/lib/basecampAi.ts`, dan implementasi server-side MongoDB (`ai_sessions`, `ai_matches`, `ai_player_stats`) sudah dibuat di `src/lib/server/basecampAiStore.ts` serta disambungkan ke `/ai`, `/match/[id]`, `/jadwal/[id]`, dan `/akun` (pada DB `PROD` yang belum memiliki koleksi `ai_*`, seluruh loader aman mengembalikan `null` / `[]`). Lihat juga laporan riset di [basecamp-ai-research-poc.md](basecamp-ai-research-poc.md) dan panduan deployment & flow produksi di [basecamp-ai-deployment-flow.md](basecamp-ai-deployment-flow.md).

| Loader | Dipakai di | Isi |
|---|---|---|
| `getAiEventSession(eventId)` | Tab Rekaman di `/jadwal/[id]` | Match per sesi, 4 pemain + posisi awal di court, rating, momen, perbandingan tim, harga |
| `getAiMatch(matchId)` | `/match/[id]` | Detail match: set, video, statistik tim, momen (dengan `startSec` untuk seek video), "Rating kamu" |
| `getAiHub()` | `/ai` tab Rekaman terbaru & Highlight | Court yang sedang live, sesi terekam, klip highlight |
| `getAiMyMatches(playerId)` | `/ai` tab Match saya | Match yang sudah diklaim pemain |
| `getAiPlayerStats(playerId)` | `/akun` tab Statistik | Form rating, gaya pukulan, heatmap + insight, klip terbaik |

Catatan:
- `getAiMatch` harus mengisi `me` hanya untuk pemain yang login dan sudah mengklaim dirinya di match itu. Pengunjung lain mendapat `me: null`.
- Setiap `href` di data bersifat opsional. Selama halamannya belum ada, chip dan kartu tampil tanpa link, jadi tidak ada link yang mengarah ke 404.

## 3. Fungsi yang belum berfungsi

| # | Halaman | Elemen | Sekarang | Yang perlu dibuat |
|---|---|---|---|---|
| F1 | Tab Rekaman event | "Ini aku · Buka …" | Membuka WhatsApp event | **Klaim pemain**: simpan bahwa akun X adalah pemain Y di match Z, lalu buka pembayaran |
| F2 | Tab Rekaman event | "Buka semua video sesi" | Membuka WhatsApp | Pembayaran per sesi/grup |
| F3 | Tab Rekaman event | Momen yang dikunci (ikon gembok) | Hanya tampilan | Buka kunci setelah bayar; momen jadi bisa diputar |
| F4 | Pembayaran | QRIS (di desain) | Belum ada | Integrasi payment gateway QRIS + webhook status bayar + hak akses rekaman per akun |
| F5 | `/match/[id]` | "Bagikan ke IG Story" | Tombol nonaktif ("Segera hadir") | Generate gambar/video story + share sheet |
| F6 | `/match/[id]` | "Download highlight" | Nonaktif kalau `highlightUrl` kosong | Backend membuat highlight reel dan mengisi `highlightUrl` |
| F7 | `/match/[id]` | Toggle "Tracking / Peta 2D" | Hanya berganti status tombol | Overlay tracking di video dan tampilan peta 2D |
| F8 | `/match/[id]` | Video | Placeholder "Video sedang disiapkan" kalau `videoUrl` kosong | URL video (sudah bisa diputar; klik momen = seek ke `startSec`) |
| F9 | `/match/[id]` | "Putar semua" | Memutar momen pertama dari daftar | Antrian otomatis: lanjut ke momen berikutnya setelah selesai |
| F10 | `/ai` | "Kabari aku kalau siap" | Tombol nonaktif | Notifikasi saat analisis selesai (push notification sudah ada di proyek, lihat `docs/pwa-push-notification.md`) |
| F11 | `/ai` | Pencarian | Menyaring sesi yang sudah dimuat (judul, venue, tanggal) | Pencarian server-side dan pencarian **nama pemain** (desain: "Cari tanggal, venue, atau nama pemain") |
| F12 | `/ai` | Filter "Semua venue" (desain) | Diganti filter jenis + "Minggu ini" | Dropdown venue dari koleksi `venues` |
| F13 | `/ai` | Court "LIVE SEKARANG" | Link opsional ke stream | Isi `href` dengan URL stream court |
| F14 | `/ai` & profil | Klip highlight | Tanpa link kalau `href` kosong | Halaman/pemutar klip, atau deep link ke `/match/[id]` pada detik tertentu |
| F15 | Profil | Badge "+ DATA AI" di Catatan Coach | Muncul hanya kalau ada data AI | Alur coach: draft AI → coach edit → terbit ke profil |
| F16 | `/match/[id]` | "Draft AI · menunggu catatan coach" | Dari `me.noteByCoach` | Alur yang sama dengan F15 |

## 4. Sebelum dinyalakan di production

- [ ] Semua loader di bagian 2 terhubung ke backend AI
- [ ] F1–F4 (klaim + bayar) selesai, atau tombolnya diganti teks yang jujur kalau pembayaran tetap lewat admin
- [ ] Harga terisi (`pricePerPlayer`, `pricePerSession`); lihat data-gaps §2
- [ ] Teks "Cara kerja" di `/ai` dicek ulang (lama proses analisis belum disebut karena belum ada angkanya)
- [ ] `NEXT_PUBLIC_ACCOUNT_DEMO` mati di production
- [ ] `/ai` ditambahkan ke `src/app/sitemap.ts`
- [ ] Cek privasi: `me` dan klip pribadi hanya untuk pemilik akun

## 5. Peta file

| Layar (frame desain v3) | Route | Komponen |
|---|---|---|
| `/ai · hub Basecamp AI` | `src/app/ai/page.tsx` | `src/components/ai/AiHubView.tsx` |
| `/match/[id] · tap angka, tonton momennya` | `src/app/match/[id]/page.tsx` | `src/components/ai/MatchView.tsx` |
| `/jadwal/[event] · Rekaman & Temukan dirimu` | `src/app/jadwal/[id]/page.tsx` | `src/components/jadwal/RecordingTab.tsx` |
| `/profil · Profil saya + Statistik AI` | `src/app/akun/page.tsx` | `AiStatsCard.tsx`, `CoachNoteCard.tsx` (di `src/components/account/profile/`), `src/components/player/PlayerHero.tsx`, `HistoryRows.tsx` |
| Preview | `src/app/ai-demo/**` | `src/components/ai/AiDemoBanner.tsx`, data di `src/lib/demoAi.ts` |
