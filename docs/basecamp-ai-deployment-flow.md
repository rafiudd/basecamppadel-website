# Panduan Deployment Produksi & End-to-End Flow: Basecamp Video Analytics (`Basecamp AI`)

Dokumen ini adalah blueprint operasional dan teknis agar fitur **Basecamp Video Analytics (`Basecamp AI`)** dapat benar-benar di-deploy ke production dan dipakai sehari-hari oleh Admin, Pemain, dan Coach Basecamp Padel.

- **Referensi Riset & Benchmark PoC**: [basecamp-ai-research-poc.md](basecamp-ai-research-poc.md)
- **Daftar Finalisasi UI v3**: [basecamp-ai-finalisasi.md](basecamp-ai-finalisasi.md)

---

## 1. Arsitektur Produksi End-to-End

```mermaid
flowchart TB
    subgraph LAPANGAN["1. Lapangan & Admin Ingestion"]
        OBS["OBS / YouTube Live\natau Upload MP4"] --> ADM["Panel Admin Event\n(/admin/events/[id])"]
        LIVE["Basecamp Live Score\n(timestamp per match)"] --> ADM
    end

    subgraph WEB["2. Next.js App (Vercel)"]
        ADM --> API_JOB["POST /api/ai/jobs"]
        API_JOB --> DB[("MongoDB PROD\nai_sessions · ai_matches\nai_player_claims · ai_orders")]
        PAY["POST /api/ai/checkout\n(QRIS Dinamis)"] --> PG["Payment Gateway\n(Midtrans / Xendit / Duitku)"]
        PG -- "Webhook Lunas\n(Signature Verified)" --> WH_PAY["POST /api/ai/webhook/qris"]
        WH_PAY --> DB
        UI["UI Publik Basecamp AI\n(/ai · /jadwal/[id] · /match/[id] · /akun)"] --> DB
    end

    subgraph GPU["3. Serverless GPU Worker (Modal / RunPod / Cloud Run L4)"]
        API_JOB -- "Async Trigger" --> W["GPU Container (NVIDIA L4)\n1. Download / Split Match\n2. YOLOv8m-Pose + TrackNetV3\n3. Homography + Rally & Pukulan\ndari lintasan bola + Master Teknik\n4. FFmpeg Tracking & Peta 2D\n5. Gemini Draft Catatan Coach"]
        W -- "Upload Video & Thumbs" --> R2["Cloudflare R2\n(Range-Enabled Streaming)"]
        W -- "Callback Selesai" --> WH_AI["POST /api/ai/webhook/complete"]
        WH_AI --> DB
        WH_AI --> PUSH["PWA Web Push\n('Analisis match kamu siap!')"]
    end

    R2 --> UI
```

---

## 2. Alur Pemakaian Fitur (4 Aktor Utama)

### A. Flow Admin / Operator Event (Input & Proses Video)
1. **Setup Court Partner (Sekali Saja per Court)**:
   - Di `/admin/venues/[id]`, admin mengunggah 1 *screenshot* lapangan kosong dari kamera statis court (ketinggian ideal `3,5–4,5 m` di belakang kaca tengah) dan menandai 12 titik lapangan (`k1..k12`) untuk disimpan pada `courts.homography_keypoints`.
2. **Input Rekaman Setelah Sesi Selesai (Hybrid Ingestion)**:
   - Admin membuka `/admin/events/[id]` → tab **Rekaman AI**.
   - Pilih sumber: **Tempel URL YouTube Live/VOD** (seperti `@Basecamppadelid`) **atau Upload MP4** langsung ke Cloudflare R2.
   - **Segmentasi Match**:
     - Jika sesi memakai **Basecamp Live** (`/admin/live`), sistem otomatis menyarankan daftar match (`M1`, `M2`, dst.) beserta *start/end timestamp* dan skor resmi dari `comp_score_log` / `matches`.
     - Jika *freeform* tanpa live score, admin cukup mengisi rentang waktu (`start` – `end`) tiap match secara manual.
     - Alternatif tanpa live score: scan otomatis jumlah pemain di lapangan tiap 2 detik menghasilkan **usulan potongan per match**, lalu admin cukup mengoreksinya di timeline.
       - Prototipe alur ini sudah berjalan lokal di `/admin/ai` (Studio AI lokal, hanya `npm run dev`).
       - Di live C2, match yang dulu dipotong manual 29:50–39:45 terdeteksi 29:27–38:45.
       - Lihat [poc-ai/README.md](../poc-ai/README.md#studio-ai-lokal-di-admin-adminai) dan bagian 7.4 laporan riset.
   - Admin menetapkan harga per pemain (mis. `Rp 25.000`) & harga buka 1 sesi grup (mis. `Rp 75.000`), lalu klik **"Mulai Analisis AI"**.
3. **Pemrosesan Asinkron**:
   - Status sesi di `/ai` langsung tampil sebagai **"Sedang diproses"** (`ready: false`).
   - Pemain yang sudah mengklik **"Kabari aku kalau siap"** di `/ai` otomatis masuk daftar penerima *Web Push Notification*.
   - Begitu GPU Worker selesai (~3,5 menit untuk match 10 menit / ~10,6 menit untuk match 30 menit di NVIDIA L4), status berubah otomatis ke **"Analisis siap"** (`ready: true`) dan notifikasi terkirim ke pemain.

### B. Flow Pemain (Temukan Dirimu → Bayar QRIS → Tonton & Belajar)
```mermaid
sequenceDiagram
    actor P as Pemain
    participant UI as Basecamp Web (/jadwal & /match)
    participant API as Next.js API
    participant PG as QRIS Gateway
    participant DB as MongoDB

    P->>UI: Buka /ai atau tab "Rekaman & Analisis" di /jadwal/[id]
    P->>UI: Pilih match (M1/M2) & tap posisi awal di lapangan ("Temukan dirimu")
    UI-->>P: Preview gratis: Rating, Jarak Lari, Pukulan, 2 judul momen terkunci
    P->>UI: Klik "Ini aku · Buka Rp 25.000" (atau "Buka semua video sesi")
    UI->>API: POST /api/ai/checkout (matchId, slotIndex, scope: player|session)
    API->>PG: Buat transaksi QRIS dinamis (expired 15 menit)
    PG-->>UI: Tampilkan QR Code QRIS
    P->>PG: Scan & bayar via e-wallet / m-banking
    PG->>API: POST /api/ai/webhook/qris (verified signature)
    API->>DB: Tandai ai_orders=paid & simpan ai_player_claims (userId <-> slotIndex)
    UI-->>P: Otomatis terbuka! Redirect ke /match/[id]
    P->>UI: Tonton video Tracking <-> Peta 2D, tap angka Master Teknik = seek momen, baca Draft AI
```

- **Aturan Privasi & Klaim**:
  - Pengunjung umum atau pemain yang belum klaim/bayar tetap bisa melihat skor tim & preview stat, tetapi momen video terkunci dan kartu **"Rating kamu"** (`me`) bernilai `null`.
  - Jika seseorang membuka **"Buka semua video sesi"** (`scope: "session"`), seluruh match dalam sesi itu terbuka untuk akun pembayar (atau dapat dibagikan via kode akses grup).
  - Setelah klaim sukses, data match otomatis masuk ke tab **"Match saya"** di `/ai` dan diagregasi ke kartu **"Statistik AI"** di `/akun` (*Form rating*, *Gaya pukulan Master Teknik*, *Heatmap area favorit*, dan *Klip terbaik*).

### C. Flow Coach Basecamp (*Human-in-the-Loop*)
1. **Tayang Instan sebagai Draft AI**:
   - Begitu GPU + Gemini selesai memproses, pemain langsung mendapat catatan evaluasi dengan label **`"Draft AI · menunggu catatan coach"`** (`noteByCoach: false`). Pemain tidak perlu menunggu lama untuk melihat videonya.
2. **Review & Upgrade oleh Coach di `/admin/coaching`**:
   - Coach membuka antrean **"Review Draft AI"** di `/admin/coaching`, melihat ringkasan angka Master Teknik + klip momen kunci pemain tersebut, lalu menyunting/memperkuat draft catatan Gemini sesuai pengamatan coach.
   - Saat Coach klik **"Terbitkan Catatan Coach"**:
     - `noteByCoach` berubah menjadi `true` → label di `/match/[id]` berubah menjadi **`"Catatan coach"`**.
     - Badge **`+ DATA AI`** aktif di `CoachNoteCard` profil pemain (`/akun`) dan opsional disinkronkan ke nilai `coaching_assessments` untuk progres **Pin Journey**.

---

## 3. Blueprint Deployment per Komponen

### 3.1 Next.js App (Vercel)
Tambahkan *environment variables* berikut di Vercel (pisah antara **Preview/Staging** → `DEV` dan **Production** → `PROD`):

| Env Variable | Staging / Preview (`DEV`) | Production (`PROD`) | Fungsi |
|---|---|---|---|
| `MONGODB_DB_NAME` | `DEV` | `PROD` | Target database MongoDB aktif |
| `NEXT_PUBLIC_BASECAMP_AI` | `1` | `1` *(saat siap launch)* | Menyalakan `/ai`, `/match/[id]`, tab Rekaman, kartu Statistik AI |
| `NEXT_PUBLIC_ACCOUNT_DEMO` | `1` | `0` *(wajib mati di prod)* | Mengunci halaman `/ai-demo` & `/akun-demo` di production |
| `AI_WORKER_URL` | URL endpoint Serverless GPU | URL endpoint Serverless GPU | Endpoint pemicu job analisis asinkron |
| `AI_WORKER_SECRET` | Random 32-byte secret | Random 32-byte secret | Auth header `Bearer` antara Next.js ↔ GPU Worker |
| `GEMINI_API_KEY` | Auth key Google AI Studio | Auth key Google AI Studio | Pembuatan *Draft Catatan Coach* & verifikasi multimodal |
| `QRIS_SERVER_KEY` / `QRIS_WEBHOOK_SECRET` | Sandbox Midtrans/Xendit | Live Midtrans/Xendit | Membuat QRIS dinamis & verifikasi signature webhook |

### 3.2 Serverless GPU Worker (Rekomendasi: Modal atau RunPod Serverless — NVIDIA L4 24 GB)
- **Kenapa Serverless GPU L4**:
  - Biaya **Rp 0 saat tidak ada match** (cocok dengan pola mabar/battle Basecamp yang terkonsentrasi sore/malam & akhir pekan).
  - 1 sesi berisi 4 match bisa dieksekusi **paralel di 4 container sekaligus**, sehingga seluruh 1 sesi selesai dalam **~4–10 menit** (bukan antre berjam-jam).
- **Spesifikasi Container (`Dockerfile`)**:
  - Base image: `pytorch/pytorch:2.6.0-cuda12.4-runtime` + `ffmpeg` + `yt-dlp`.
  - Pre-bake model *weights* di dalam image agar *cold start* < 15 detik tanpa download ulang tiap job:
    - `yolov8m-pose.pt`;
    - `TrackNet_best.pt` dari checkpoint resmi [qaz812345/TrackNetV3](https://github.com/qaz812345/TrackNetV3) (MIT), dimuat dengan `torch.load(..., weights_only=True)`.
  - Kode pipeline: [poc-ai/scripts/ball_tracknet.py](../poc-ai/scripts/ball_tracknet.py) (bola), [run_padel_coach_poc.py](../poc-ai/scripts/run_padel_coach_poc.py) (pemain + render), [shot_detection.py](../poc-ai/scripts/shot_detection.py) (rally & pukulan), [shot_and_match_analyzer.py](../poc-ai/scripts/shot_and_match_analyzer.py) (statistik + Gemini).
  - Ukuran nyata di GPU kecil (RTX 3050 laptop 4 GB, tanpa TensorRT): match 9 menit selesai **±5 menit di 480p**, **±10–11 menit di 1080p** (analisis + video Tracking di resolusi & fps asli).
    - TrackNet *non-overlap* ±100 fps di 480p (±2,8 menit), ±57 fps di 1080p (±4,7 menit; decode 1080p jadi batasnya).
    - Pemain + peta 2D ±2 menit; render video Tracking 1080p30 ±3,2 menit dengan libx264.
    - Pakai NVENC di worker (`h264_nvenc`, driver ≥ 610) agar render/potong 1080p tidak membebani CPU; decode bisa dipindah ke NVDEC bila TrackNet jadi lambat.
    - L4 seharusnya lebih cepat.
  - Timeout per job: `1800s` (30 menit), *concurrency*: `1` match per GPU container, *max workers*: `4–6`.
- **Kontrak Webhook Worker → Next.js**:
  - Next.js mengirim `POST ${AI_WORKER_URL}/analyze` dengan `{ jobId, sessionId, matchId, sourceUrl, startSec, endSec, courtHomography, masterTeknikList, callbackUrl }`.
  - Setelah selesai upload ke R2, Worker memanggil `POST ${callbackUrl}` (`/api/ai/webhook/complete`) dengan header `Authorization: Bearer ${AI_WORKER_SECRET}` membawa payload terstruktur (`stats`, `moments`, `players`, `videoUrl`, `video2dUrl`, `geminiNote`).

### 3.3 Cloudflare R2 & Upgrade `workers/storage` (Wajib Sebelum Launch)
Pada hasil audit `workers/storage/src/index.ts`, ada **2 peningkatan wajib** sebelum video panjang (30 menit, ~150–250 MB) dilayani di production:
1. **Tambahkan prefix `ai/` pada regex `KEY`** di `workers/storage/src/index.ts`:
   ```ts
   const KEY = /^(players|avatars\/[0-9a-f-]{36}|classes\/(photos|videos)|ai\/(videos|thumbs))\/[0-9a-f-]{36}\.(jpe?g|png|webp|gif|mp4|webm|mov)$/;
   ```
2. **Aktifkan HTTP `Range` Request (`206 Partial Content`)** pada handler `GET` Worker (atau gunakan Custom Domain R2 langsung seperti `media.basecamppadel.id` untuk read publik):
   - Safari/iOS dan fitur *tap-to-seek* (`v.currentTime = m.startSec`) di `MatchView.tsx` **membutuhkan** `Accept-Ranges: bytes` + status `206 Partial Content` agar lompat ke detik momen berlangsung instan tanpa mengunduh seluruh file MP4 dari awal.
   - **Lifecycle Rule R2**: Atur *auto-delete* untuk file mentah (`raw/`) setelah 7 hari, sementara video hasil Tracking & Peta 2D disimpan 90–365 hari.

### 3.4 Skema Koleksi MongoDB Produksi
| Koleksi | Dokumen & Field Kunci | Index Wajib |
|---|---|---|
| `ai_sessions` | `id`, `event_id`, `event_slug`, `date`, `kind`, `title`, `venue`, `court`, `scores[]`, `ready`, `price_per_player`, `price_per_session`, `clips[]` | `{ event_id: 1 }`, `{ event_slug: 1 }`, `{ date: -1 }` |
| `ai_matches` | `id`, `session_id`, `event_id`, `label`, `score`, `sets[]`, `video_url`, `video_2d_url`, `highlight_url`, `players[4]`, `compare[]`, `stats[]`, `moments[]` (dengan `skill_id`), `gemini_analysis` | `{ id: 1 }` (unique), `{ session_id: 1 }`, `{ event_id: 1 }` |
| `ai_player_claims` | `id`, `match_id`, `session_id`, `slot_index` (`0..3`), `user_id`, `player_id`, `access_scope` (`player`\|`session`), `order_id`, `coach_note_override`, `note_by_coach` | `{ match_id: 1, slot_index: 1 }` (unique), `{ user_id: 1 }`, `{ player_id: 1 }` |
| `ai_orders` | `id`, `user_id`, `session_id`, `match_id`, `slot_index`, `scope`, `amount_idr`, `provider` (`midtrans`\|`xendit`), `provider_ref`, `qris_payload`, `status` (`pending`\|`paid`\|`expired`), `paid_at` | `{ provider_ref: 1 }` (unique), `{ user_id: 1, status: 1 }` |
| `ai_player_stats` | `player_id`, `match_count`, `form[]`, `shots_over_matches`, `shots[]`, `area` (`spots[]`, `insights[]`), `clips[]`, `my_matches[]` | `{ player_id: 1 }` (unique) |

---

## 4. Estimasi Biaya Operasional & Unit Economics

Estimasi untuk **1 match berdurasi 30 menit** (1080p/720p @ 30 fps) dengan harga jual contoh **Rp 25.000 / pemain** (atau **Rp 75.000 / sesi grup**):

| Komponen Biaya | Estimasi per Match (30 mnt) | Keterangan |
|---|---:|---|
| **Serverless GPU (NVIDIA L4, ~10,6 mnt)** | ~Rp 2.500 – Rp 3.500 | ~\$0,80–\$1,00/jam L4 pay-per-second |
| **Gemini API (`gemini-3.5-flash-lite` / `gemini-4-hydrogen`)** | < Rp 200 | Structured JSON + 2–4 *frame* multimodal |
| **Cloudflare R2 Storage + Egress** | ~Rp 100 / bulan | Egress R2 gratis (\$0); penyimpanan \$0,015/GB/bulan |
| **Biaya QRIS (MDR 0,7%)** | ~Rp 175 – Rp 525 | Dihitung dari transaksi Rp 25.000 – Rp 75.000 |
| **Total Biaya Langsung / Match** | **~Rp 3.000 – Rp 4.400** | **Break-even cukup dari 1 pemain** yang membuka rekaman |

> Jika dari 4 pemain dalam 1 match rata-rata 2 pemain membuka rekaman (Rp 50.000) atau 1 grup membeli paket sesi (Rp 75.000), **gross margin mencapai ~88%–94%**, dengan biaya infrastruktur **Rp 0 saat tidak ada pertandingan**.

---

## 5. Checklist Siap Production (Go-Live)

- [ ] Upgrade `workers/storage` (atau Custom Domain R2) agar mendukung `HTTP 206 Partial Content` (`Range` header) & prefix `ai/`.
- [ ] Pasang standar kamera court partner (tinggi `3,5–4,5 m`, *clean feed* tanpa bar OBS bawah) + simpan 12 titik homografi per court.
- [ ] Bangun endpoint `POST /api/ai/jobs`, `POST /api/ai/webhook/complete`, `POST /api/ai/checkout`, dan `POST /api/ai/webhook/qris` (verifikasi *signature* + *idempotent upsert*).
- [ ] Tambahkan tab **Rekaman AI** di `/admin/events/[id]` dan antrean **Review Draft AI** di `/admin/coaching`.
- [ ] Pastikan `NEXT_PUBLIC_ACCOUNT_DEMO=0` di Vercel Production, lalu aktifkan `NEXT_PUBLIC_BASECAMP_AI=1` dan tambahkan `/ai` ke `src/app/sitemap.ts`.
- [ ] Uji keamanan: pastikan pengunjung tanpa klaim/bayar tidak menerima `videoUrl` penuh atau objek `me` pada `/match/[id]`.
- [ ] Putuskan cara menampilkan statistik per pukulan. Saat ini ±55% pukulan (kebanyakan tim dekat kamera) disimpulkan, bukan terlihat (`detected: "inferred"`). Pilihannya:
  - *fine-tune* TrackNet dengan frame padel berlabel dulu, atau
  - tampilkan angka per pukulan sebagai perkiraan, dan pakai hanya pukulan yang terlihat untuk momen video.
