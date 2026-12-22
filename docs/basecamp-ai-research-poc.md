# Riset & Proof of Concept: Basecamp Video Analytics (`Basecamp AI`)

Dokumen ini merangkum hasil riset model AI, eksekusi lokal pada video pertandingan nyata Basecamp Padel, evaluasi akurasi/waktu proses/*resource*, daftar limitasi teknis, serta rekomendasi arsitektur implementasi untuk pengembangan fitur **Basecamp Video Analytics (`Basecamp AI`)**.

- **Tanggal Riset & PoC**: 4 Desember 2026
- **Pembaruan 8 Desember 2026**: pelacakan bola TrackNetV3 di GPU, deteksi pukulan & rally dari lintasan bola, dan Studio AI lokal di `/admin/ai` (potong live penuh per match). Lihat **bagian 7**; bagian 1–6 adalah hasil riset 4 Desember.
- **Database Referensi**: MongoDB `PROD` (**100% Read-Only** — hanya membaca 41 item aktif koleksi `coaching_skills` / Master Teknik tanpa operasi tulis apa pun)
- **Video Uji Utama**: [Basecamp Padel Battle At Padel Hubz C2](https://www.youtube.com/watch?v=BMZvTDYtdYs) (`@Basecamppadelid`), diisolasi tepat **1 match tunggal** (`menit 29:50 – 39:45`, durasi `595 detik` / `09:55`, `17.850 frame` @ `30 fps`, `854×480` H.264 + AAC)
- **Kontrak UI Target**: Mockup UI Basecamp AI v3 (`DEV-843`) di [src/lib/basecampAi.ts](../src/lib/basecampAi.ts) (`/ai`, `/match/[id]`, tab *Rekaman & Analisis* di `/jadwal/[id]`, dan kartu *Statistik AI* di `/akun`)

---

## 1. Hasil Riset Model & Referensi

### 1.1 Referensi 1 — `OmarhAhmed/ai-padel-coach` (Hugging Face)
Repositori ini adalah adaptasi *headless* dari `Joao-M-Silva/padel_analytics` yang menyediakan 4 *weights* model *computer vision* (~243 MB via Git LFS):

| Sub-Model | File Weight | Ukuran | Tugas Utama | Catatan Temuan Teknis |
|---|---|---|---|---|
| **Player Detection** | `players_detection/yolov8m.pt` | 50 MB | Deteksi pemain + `ByteTrack` dalam `PolygonZone` | Akurat di kamera *court* (`81,2%` *4-player recall*), tetapi berat di CPU (`651,8 ms/frame`). |
| **Player Pose (13-DOF)** | `players_keypoints_detection/model.pt` | 51 MB | Estimasi 13 titik sendi tubuh kustom padel | Dilatih eksklusif di resolusi `1280px` kamera *broadcast* tinggi; pada sudut kaca belakang Basecamp di `640px`, *recall* anjlok ke `6,6%`. |
| **Ball Tracking** | `ball_detection/TrackNet_best.pt` + `InpaintNet_best.pt` | 130 MB + 6 MB | *Heatmap* 8-frame + interpolasi oklusi bola | Mode *default sliding-window ensemble* (`step=1`) memproses tiap frame 8× ulang (`2.236 ms/frame` di CPU), namun memberi *visibility* `62,5%`. |
| **Court Keypoints** | `court_keypoints_detection/model.pt` | 6,4 MB | Deteksi otomatis 12 titik lapangan | Gagal total (`0,0%` deteksi) pada kamera *eye-level* kaca belakang Padel Hubz C2 karena *baseline* dekat terpotong bingkai bawah & bar OBS. |

**5 Bug Bawaan Repo yang Ditemukan & Di-patch saat Eksekusi Lokal:**
1. `trackers/ball_tracker/ball_tracker.py` (baris 174 & 190): `torch.load()` tanpa `map_location="cpu"` dan `weights_only=False` → *crash* pada PyTorch ≥ 2.6 CPU-only.
2. `trackers/ball_tracker/ball_tracker.py` (baris 465): memanggil `.cuda()` secara *hardcoded* pada tensor `InpaintNet` alih-alih `.to(self.DEVICE)`.
3. `trackers/players_keypoints_tracker/players_keypoints_tracker.py` (baris 206): mengecek `len(tensor) == 2` padahal seharusnya `tensor.ndim == 2`, menyebabkan *crash* ketika hanya 1 pemain terdeteksi.
4. `analytics/data_analysis.py` (baris 44): memodifikasi list dengan `del list[i]` di tengah iterasi naik saat `ByteTrack` menerbitkan `tracker_id > 4`.
5. `trackers/runner.py` (baris 72): merender output dengan FourCC `mp4v` (MPEG-4 Part 2) yang tidak dapat diputar oleh elemen `<video>` HTML5 browser modern tanpa *re-encode* `libx264` (`avc1`).

### 1.2 Referensi 2 — `guillecartes/Padel-Shot-Classification-and-Dataset` (GitHub)
- **Temuan Kritis Modalitas**: Dataset `Dataset.csv` (`2.328` sampel pukulan, `13` kelas, `12` pemain unik) **berbasis sensor wearable IMU** (akselerometer 3-sumbu `Ax/Ay/Az` + giroskop 3-sumbu `Vx/Vy/Vz`, 40 *timestep* = 240 fitur per pukulan), **bukan frame video**.
- Model ini **tidak bisa menerima input video kamera lapangan secara langsung**, tetapi:
  1. Taksonomi 13 pukulannya (`D, R, DP, RP, GD, GR, GDP, GRP, VD, VR, B, RM, S`) selaras langsung dengan Master Teknik Basecamp (`Forehand`, `Backhand`, `Backwall FH/BH`, `Lob`, `Volley FH/BH`, `Bandeja`, `Smash datar`, `Servis`).
  2. Hasil eksperimen benchmark lokal menunjukkan celah generalisasi antar-pemain (*unseen-player drop*):

| Algoritma (Dataset IMU 13 Kelas) | Stratified 70/30 Accuracy | Stratified F1-Macro | Unseen-Player Accuracy | Unseen-Player F1-Macro | Waktu Latih CPU |
|---|---:|---:|---:|---:|---:|
| **SVM (RBF)** | **92,56%** | **0,9201** | **73,03%** | **0,7262** | 0,52 s |
| **1D-CNN (PyTorch, 35 epoch)** | 89,84% | 0,8951 | 63,78% | 0,6329 | 37,84 s |
| **Dense MLP (128-64)** | 88,27% | 0,8757 | — | — | 31,87 s |
| **KNN (k=5)** | 82,69% | 0,8211 | — | — | 0,002 s |
| **Decision Tree** | 59,94% | 0,5988 | — | — | 0,69 s |

> **Pelajaran Riset**: Penurunan ~19–26 poin akurasi pada *unseen-player split* membuktikan bahwa klasifikasi pukulan padel sangat sensitif terhadap gaya ayunan individu. Validasi model video di masa depan **wajib** memakai *leave-one-match/player-out split*, bukan *random frame split*.

### 1.3 Pendekatan Tambahan yang Digunakan di PoC (Di Luar 2 Referensi Utama)
1. **Two-Stage Far-Court Zoom `YOLOv8n-Pose` (COCO 17-Keypoint)**: Mengatasi keterbatasan pemain lapangan seberang yang hanya berukuran `38–78 px` di balik jaring net dengan menjalankan 2 pass ringan (ROI dekat `imgsz=448` + *crop zoom 2×* lapangan seberang `imgsz=512`). Hasilnya meningkatkan *4-player recall* dari **6,6% → 79,7%** dan mempercepat inferensi pose hingga **14,5×** dibanding default `1280px`.
2. **Fixed 12-Point Court Homography**: Kalibrasi matriks proyeksi `H` lapangan `10m × 20m` terhadap garis putih lapangan biru Padel Hubz C2 menghasilkan *mean reprojection error* hanya **8,45 cm (`0,0845 m`)** dengan biaya `0 ms/frame`.
3. **Hybrid Continuity-Gated Yellow Ball Tracker**: Mengombinasikan *background median subtraction*, *frame-to-frame motion*, filter warna HSV bola kuning-hijau, dan *2-frame continuity gate* (`≤ 130 px`) untuk menolak *false positive* di area penonton/logo sponsor. *Sejak 8 Desember hanya cadangan bila checkpoint TrackNet tidak ada (bagian 7.2): pada rekaman HP pelacak ini "menemukan" bola di 92% frame.*
4. **Google Gemini Interactions API (`google-genai` SDK, `gemini-3.5-flash-lite`)**: Menerima *frame* pertandingan multimodal + telemetri kuantitatif + daftar 41 Master Teknik DB `PROD` dengan *Structured Output JSON Schema* untuk menghasilkan ringkasan taktis, *playstyle tag*, dan *Draft Catatan Coach* dalam Bahasa Indonesia alami.

---

## 2. Katalog Analytics & Pemetaan ke 41 Master Teknik DB `PROD`

Dari `PROD.coaching_skills` (41 item aktif: 25 `teknik` + 16 `in_game`), berikut kemampuan ekstraksi pada PoC saat ini:

| Scope Riset | Output Analytics yang Dihasilkan PoC | Pemetaan Master Teknik (`PROD.coaching_skills`) | Kesiapan Saat Ini |
|---|---|---|---|
| **1. Player Detection & Tracking** | Posisi 4 pemain stabil (`A1 Kiri`, `A2 Kanan`, `B1 Kiri`, `B2 Kanan`), koordinat awal *Temukan dirimu* (`x, y %`), video overlay + 17-sendi pose | — | **Tinggi (MVP Ready)** — *recall* 79,7% pada 480p *back-glass* |
| **2. Ball Detection & Tracking** | Trajektori bola 2D piksel & proyeksi court meter, *comet trail* pada video, segmentasi `19` rally aktif | — | **Menengah** — `62,5%` *visibility* di `TrackNet` (GPU), `38,8%` di *fast HSV+motion* (CPU). *8 Des: TrackNetV3 dipakai untuk semua frame; bola di setengah court jauh terlihat baik, di setengah court dekat hampir tidak tertangkap (bagian 7.2)* |
| **3. Shot Detection & Classification** | `235` pukulan terdeteksi pada 1 match `09:55`, dikelompokkan ke `15` kelas Master Teknik & `statKey` interaktif UI | `Lob`, `Dejada (drop volley)`, `Forehand`, `Backhand`, `Servis`, `Return servis`, `Block`, `Volley FH`, `Volley BH`, `Backwall FH`, `Backwall BH`, `Passing shot`, `Smash x3 / x4`, `Chiquita`, `Bandeja` | **PoC Heuristik (Perlu Supervised BiLSTM/VLM untuk Produksi)**. *8 Des: rally & pukulan dihitung dari lintasan bola, ±6–7 pukulan/rally, ±55% pukulan disimpulkan dari aturan bergantian (bagian 7.3)* |
| **4. Player Movement Analysis** | Jarak tempuh (`distanceM`), `% waktu di net` (`netPct`), `% deadzone`, `% area belakang`, *heatmap* 2D (`AiCourtArea.spots`), video *Peta 2D* sinkron | `Positioning`, `Transisi nyerang ↔ bertahan`, `Merebut & jaga net`, `Footwork / split-step`, `Stamina` | **Tinggi (MVP Ready)** — akurat di sisi dekat, perlu kamera tinggi untuk kurangi *depth jitter* sisi jauh |
| **5. Match Statistics** | Perbandingan tim per jenis pukulan (klik angka → *seek* video ke detik momen), daftar rally panjang (`≥ 8` pukulan), estimasi poin rally & AI Rating (`0.0–10.0`) | Semua kategori `teknik` + `Pemilihan pukulan` | **Menengah** — statistik pukulan siap, **skor game resmi wajib sinkron dari OBS/admin** |
| **6. AI-Generated Performance Analysis** | Ringkasan taktis match, *playstyle tag* (`Raja net agresif`, `Pengatur tempo lob`, dll.), *Draft Catatan Coach* per pemain + rekomendasi latihan mengacu Master Teknik | Seluruh 41 item `teknik` & `in_game` (`Positioning`, `Baca permainan lawan`, `Footwork / split-step`, dll.) | **Tinggi (Production Ready)** — latensi Gemini `5,17 detik/match` |

---

## 3. Evaluasi Akurasi, Processing Time & Kebutuhan Resource

### 3.1 Lingkungan Pengujian Lokal
- **CPU**: Intel Core i5-8250U (4 Core / 8 Thread @ 1,60–3,40 GHz) — **Tanpa GPU NVIDIA (CPU-only)**
- **RAM**: 11 GiB total (~6,1 GiB tersedia) · **OS**: Ubuntu 24.04 Linux x86_64 · **PyTorch**: `2.15.0+cpu`

### 3.2 Benchmark Per Sub-Model (Resolusi `854×480` @ 30 fps)

| Model / Konfigurasi | Latensi CPU (ms/frame) | FPS CPU | Metrik Kualitas Terukur | Catatan |
|---|---:|---:|---|---|
| `ai-padel-coach` `yolov8m.pt` (`640px`) | 651,8 ms | 1,53 fps | 4-player recall **81,2%** (`3,25/4`) | Akurat, butuh GPU untuk real-time |
| `ai-padel-coach` `YOLO-Pose 13kp` (`1280px` default) | 2.301,9 ms | 0,43 fps | — | Sangat berat di CPU |
| `ai-padel-coach` `YOLO-Pose 13kp` (`640px`) | 610,5 ms | 1,64 fps | 4-player recall **6,6%** (`0,27/4`) | *Domain shift* parah di sudut kamera rendah |
| `ai-padel-coach` `YOLO Court Keypoints` (`640px`) | 92,2 ms | 10,85 fps | Court detected **0,0%** | Gagal karena *baseline* dekat terpotong |
| `ai-padel-coach` `TrackNet + InpaintNet` (default `step=1`) | 2.236,4 ms | 0,45 fps | Ball visibility **62,5%** | Akurasi bola terbaik di antara opsi *open-source* |
| `TrackNet` *non-overlapping* (`step=8`) | 341,0 ms | 2,93 fps | Ball visibility **20,3%** | 6,56× lebih cepat, tapi *recall* bola turun tajam |
| **PoC: Two-Stage Zoom `YOLOv8n-Pose` (COCO-17)** | **158,7 ms** | **6,30 fps** | 4-player recall **79,7%** | **14,5× lebih cepat** dari `1280px`, tangkap 4 pemain + pose |
| **PoC: Fixed 12-Point Homography** | **0,0 ms** | ∞ | Error **0,0845 m** (8,45 cm) | Cukup kalibrasi 1× per kamera statis |
| **PoC: Gemini Coaching Analysis (`gemini-3.5-flash-lite`)** | 5.170 ms / match | — | 100% valid JSON Schema | Termasuk 2 *frame* multimodal + 4 profil pemain |

### 3.3 Waktu Proses 1 Match Utuh (`09:55`) & Proyeksi Infrastruktur Cloud GPU

| Skenario Pipeline | Hardware | Peak RAM / VRAM | Waktu Proses 1 Match (10 mnt) | Waktu Proses 1 Match (30 mnt) | Estimasi Biaya / Match 30 mnt |
|---|---|---|---:|---:|---:|
| `ai-padel-coach` Default (`30 fps`) | CPU i5-8250U (lokal) | 1,56 GB RAM | ~26,4 jam | ~79,2 jam | Tidak layak produksi |
| **PoC Optimized (`3 fps` pose + `15 fps` ball/render)** | **CPU i5-8250U (lokal)** | **0,59 GB RAM** | **5,1 menit (`305,7 s`)** | **~15,3 menit** | \$0 (Dev/PoC lokal) |
| **Produksi Full Pipeline (`YOLOv8m-Pose` + `TrackNetV3` @ 30 fps)** | **Cloud GPU NVIDIA T4 (16 GB)** | ~4,5 GB VRAM | ~7,1 menit | ~21,4 menit | ~\$0,15 – \$0,25 / match |
| **Produksi Full Pipeline (TensorRT FP16 @ 30 fps)** | **Cloud GPU NVIDIA L4 (24 GB)** | ~5,0 GB VRAM | **~3,5 menit** | **~10,6 menit** | **~\$0,12 – \$0,20 / match** |
| **Gemini API (`gemini-3.5-flash-lite` / `gemini-4-hydrogen`)** | Serverless API | — | ~5 detik | ~8 detik | < \$0,01 / match |

---

## 4. Hasil Proof of Concept (PoC) yang Sudah Berjalan

Seluruh artefak PoC telah dieksekusi nyata tanpa menyentuh database `PROD`:
- **Pipeline Script**:
  - [poc-ai/scripts/fetch_prod_master_teknik.mjs](../poc-ai/scripts/fetch_prod_master_teknik.mjs) (*read-only* export 41 Master Teknik `PROD`)
  - [poc-ai/scripts/download_match_clip.py](../poc-ai/scripts/download_match_clip.py) (isolasi tepat 1 match `29:50–39:45`)
  - [poc-ai/scripts/calibrate_court.py](../poc-ai/scripts/calibrate_court.py) (homografi 12 titik lapangan, error `8,45 cm`)
  - [poc-ai/scripts/run_padel_coach_poc.py](../poc-ai/scripts/run_padel_coach_poc.py) (tracking + render video H.264 Tracking & Peta 2D)
  - [poc-ai/scripts/shot_and_match_analyzer.py](../poc-ai/scripts/shot_and_match_analyzer.py) (klasifikasi Master Teknik + Gemini Multimodal Coaching)
  - [poc-ai/scripts/eval_imu_shot_dataset.py](../poc-ai/scripts/eval_imu_shot_dataset.py) (benchmark dataset 13 pukulan referensi ke-2)
- **Output Data, Cloud Storage & Database `DEV`**:
  - [src/data/poc-ai-result.json](../src/data/poc-ai-result.json) (memenuhi kontrak `AiEventSession`, `AiMatchDetail`, `AiPlayerStats`, `AiHub`, `AiMyMatch`)
  - **Cloudflare R2** (`HTTP/2 200`): video Tracking (`43,13 MB`, `.../classes/videos/a1000000-0000-4000-8000-000000000001.mp4`), video Peta 2D (`9,83 MB`, `.../classes/videos/a1000000-0000-4000-8000-000000000002.mp4`), dan 12 *thumbnail* klip
  - **MongoDB `DEV`** (DB `PROD` 100% *read-only*): `DEV.ai_sessions` (`poc-session-1`), `DEV.ai_matches` (`poc-M1`), `DEV.ai_player_stats` (`poc-featured`), dan 1 event selesai `DEV.events` (`poc-basecamp-battle-padel-hubz-c2`) melalui [poc-ai/scripts/publish_poc_to_r2_and_dev.mjs](../poc-ai/scripts/publish_poc_to_r2_and_dev.mjs)
  - Loader produksi di [src/lib/server/basecampAiStore.ts](../src/lib/server/basecampAiStore.ts) sudah terhubung ke `/ai`, `/match/[id]`, `/jadwal/[id]`, `/akun` (`NEXT_PUBLIC_BASECAMP_AI=1`), serta mode perbandingan `?source=poc` di `/ai-demo` (`NEXT_PUBLIC_ACCOUNT_DEMO=1`).
- **Studio AI Lokal (`/admin/ai`, sejak 8 Des)**: memproses rekaman mana pun dari admin website di komputer sendiri (hanya saat `npm run dev`, tidak menulis ke DB/R2). Cara pakai & setup ada di [poc-ai/README.md](../poc-ai/README.md#studio-ai-lokal-di-admin-adminai).
- **Cara Mencoba di Mockup UI v3 Lokal**:
  Jalankan `NEXT_PUBLIC_ACCOUNT_DEMO=1 npm run dev`, lalu buka:
  - `/ai-demo?source=poc` (Tab *Rekaman & Analisis* + *Temukan dirimu* dengan 4 posisi nyata)
  - `/ai-demo/match?source=poc` (Video Tracking ↔ Peta 2D sinkron + klik angka statistik Master Teknik untuk *seek* momen + *Draft Catatan Coach* Gemini)
  - `/ai-demo/hub?source=poc` (Hub Basecamp AI dengan klip thumbnail asli)
  - `/akun-demo?source=poc` (Kartu *Statistik AI* dengan *heatmap* & *insights* nyata)

---

## 5. Limitasi Model & Tantangan Lapangan yang Ditemukan

1. **Sudut & Tinggi Kamera (`droidcam.app` setinggi mata di kaca belakang)**:
   - Pemain di sisi dekat sering keluar bingkai bawah saat mundur rapat ke kaca belakang (terdeteksi `46–66%` frame vs `74–82%` di sisi jauh).
   - Di sisi lapangan jauh, 1 piksel pergeseran titik kaki setara `~0,35 m` kedalaman (`y`), sehingga estimasi jarak lari Tim B (`430–482 m`) masih cenderung sedikit lebih tinggi dibanding Tim A (`151–274 m`) walau sudah diberi *smoothing* & *deadband*.
   - Bar scoreboard OBS menutupi `17%` bagian bawah frame (`y ≥ 397`), sehingga *clean feed* kamera (sebelum overlay OBS) jauh lebih ideal untuk input AI.
2. **Klasifikasi Pukulan Heuristik 2D vs Supervised Model**:
   - Pada sampling pose 3 fps dengan jeda oklusi bola > 1,38 detik, sebagian pukulan *groundstroke* tinggi atau jeda oklusi ikut terklasifikasi ke `Lob` (`116` dari `235` pukulan). *8 Des: dengan aturan Lob baru di atas lintasan bola 30 fps, Lob tinggal `5` dari `183` pukulan (bagian 7.3).*
   - Pembedaan pukulan halus Master Teknik seperti `Bandeja` vs `Víbora` vs `Rulo` vs `Gancho` atau `Contrapared` belum dapat diandalkan hanya dari aturan 2D monokular — memerlukan *temporal classifier* (`BiLSTM`/`ST-GCN` di atas sekuens pose 30 fps seperti `efdezfraga-dot/padel-shot-classifier`) atau verifikasi klip pendek VLM (`Gemini`).
3. **Deteksi Skor & Batas Match Otomatis**:
   - Model CV tidak dapat membaca skor pertandingan secara andal jika papan skor OBS tidak aktif (`LIVE TANPA EVENT` 0-0 sepanjang stream) dan tidak selalu akurat membedakan *unforced error* kaca/net vs *winner* tanpa log skor.
4. **Identitas Pemain (*Re-Identification*)**:
   - Kamera tidak mengenal nama akun pemain Basecamp secara otomatis; alur **"Temukan dirimu"** di UI v3 (tap posisi awal di lapangan → klaim akun → simpan ke DB) sudah merupakan keputusan produk yang tepat untuk mengatasi hal ini.

---

## 6. Rekomendasi Implementasi ke Basecamp Video Analytics

### 6.1 Standar Perekaman Court Partner (Dampak Akurasi Terbesar, Biaya Terendah)
- **Pasang kamera statis di ketinggian `3,5 – 4,5 meter`** di belakang kaca tengah (sudut miring ~25°–30° ke bawah) agar **seluruh 4 sudut lapangan (`k1..k12`) terlihat utuh** tanpa terpotong — ini langsung mengatasi masalah *depth jitter* sisi jauh dan hilangnya pemain dekat di kaca belakang.
- **Rekam *clean feed* 1080p @ 30 fps** langsung dari kamera/OBS (sebelum bar scoreboard bawah ditempel), dan simpan **1 file konfigurasi homografi per court** di koleksi `courts.homography_keypoints` (kalibrasi sekali saat pemasangan).
- **Hubungkan event/skor dari sistem Basecamp Live** (`event_matches` / `comp_score_log`) dengan *timestamp* video agar pemotongan per-match dan skor set 100% akurat tanpa menebak dari CV.

### 6.2 Arsitektur Produksi yang Direkomendasikan

```mermaid
flowchart LR
    CAM["Kamera Court / OBS\n(Clean Feed 1080p30)"] --> R2["Cloudflare R2\n(Raw Match MP4)"]
    R2 --> Q["Job Queue\n(Redis / Upstash / Cloud Tasks)"]
    Q --> GPU["Serverless GPU Worker\n(Modal / RunPod / Cloud Run L4)\nYOLOv8m-Pose + TrackNetV3"]
    GPU --> GEM["Gemini Interactions API\n(Draft Catatan Coach + Verifikasi Klip)"]
    GPU & GEM --> MDB[("MongoDB PROD\n(ai_sessions, ai_matches,\nai_player_claims)")]
    GPU --> CLIP["FFmpeg Highlight & 2D Renderer\n-> Cloudflare R2 CDN"]
    MDB --> WEB["Next.js App\n(src/lib/basecampAi.ts)"]
    MDB --> PUSH["Web Push Notification\n('Analisis match kamu siap!')"]
```

### 6.3 Skema Koleksi MongoDB Baru (Menghubungkan Loader `src/lib/basecampAi.ts`)
Tambahkan 3 koleksi terpisah (tanpa mengubah skema lama):
1. `ai_sessions`: `event_id`, `venue_id`, `court_id`, `status` (`queued` | `processing` | `ready` | `failed`), `price_per_player`, `price_per_session`, `created_at`.
2. `ai_matches`: `session_id`, `event_match_id`, `label`, `video_url`, `video_2d_url`, `highlight_url`, `sets`, `stats[]`, `moments[]` (dengan `skill_id` referensi `coaching_skills`), `detected_slots[4]` (posisi awal, rating, `distanceM`, `netPct`, `heatmap_spots`, `gemini_draft_note`).
3. `ai_player_claims`: `match_id`, `slot_index`, `player_id`, `user_id`, `paid` (untuk integrasi QRIS F1–F4), `coach_note_override`, `note_by_coach` (alur F15–F16 *Human-in-the-Loop* Coach → rapor).

### 6.4 Roadmap Implementasi Bertahap
- **Fase 1 — MVP Produksi (3–4 minggu)**: Deploy GPU worker serverless (NVIDIA L4) menjalankan `YOLOv8m-Pose` + `TrackNet` + Fixed Homography per court + Gemini Draft Coach Notes, sambungkan 5 loader di `src/lib/basecampAi.ts` ke `ai_sessions`/`ai_matches`/`ai_player_claims`, aktifkan *push notification* selesai proses, dan integrasikan alur klaim + pembayaran QRIS.
- **Fase 2 — Akurasi Master Teknik (4–6 minggu)**: *Fine-tune* TrackNet dengan frame padel berlabel posisi bola, terutama bola di setengah court dekat kamera (bagian 7.5), supaya pukulan tim dekat terlihat langsung, bukan disimpulkan. Kumpulkan `1.500–2.500` klip pukulan berlabel dari video Basecamp Padel (diverifikasi coach Basecamp menggunakan 25 label `teknik` di `PROD.coaching_skills`), lalu latih model temporal **BiLSTM di atas sekuens pose 30 fps** (mengadopsi arsitektur `efdezfraga-dot/padel-shot-classifier`) + *VLM verification* Gemini untuk pukulan overhead halus (`Bandeja` vs `Víbora` vs `Smash x3/x4`).
- **Fase 3 — Live Analytics & Viral Growth**: Auto-generate *vertical highlight reel* 9:16 ("Bagikan ke IG Story" F5) dan *auto-sync* poin dengan papan skor OBS Basecamp Live.

---

## 7. Pembaruan 8 Desember 2026: Bola TrackNetV3 & Pukulan dari Lintasan Bola

Diuji di dua rekaman: **C2 M3** (live `BMZvTDYtdYs`, potongan 29:27–38:45, 9:18, 854×480) dan **LAV** (rekaman HP, 9:32, 640×360). Mesin: laptop RTX 3050 4 GB. Semua hasil hanya di `poc-ai/jobs/` (lokal); tidak ada yang ditulis ke DB atau R2.

> **Catatan resolusi (9 Des)**: LAV (`_SCnW1FDN5c`) tersedia sampai 1080p, tetapi terunduh 360p. Penyebabnya aturan unduh lama "maks 480p", sedangkan video itu tidak punya versi 480p. Sekarang Studio mengunduh resolusi tertinggi sampai 1080p dan **menganalisis di resolusi yang sama** (video Tracking ikut resolusi & fps asli). Angka LAV di bawah masih dari sumber 360p; ulangi setelah unduh ulang. Pada 2 menit live LAV Grand Final, 480p dan 1080p menemukan rally yang sama persis; 1080p melihat bola di ±5% lebih banyak frame, dengan waktu proses ±2× lebih lama. C2 memang hanya tersedia sampai 480p.

### 7.1 Ringkasan
- **Bola**: TrackNetV3 (checkpoint resmi) dijalankan di GPU untuk **semua frame**, ±100 fps. Hasil deteksinya jauh lebih bersih dari pelacak warna.
- **Rally & pukulan**: tidak lagi dari "bola dekat pemain di sampel 3 fps", tetapi dari lintasan bola 30 fps ([poc-ai/scripts/shot_detection.py](../poc-ai/scripts/shot_detection.py)).
- **Hasil**: jumlah rally dan pukulan per match sekarang wajar (±6–7 pukulan/rally), dan Lob turun dari 27–40% ke 3–4%.
- **Batasan utama**: bola di setengah court dekat kamera hampir tidak pernah tertangkap. Akibatnya ±55% pukulan (kebanyakan tim dekat) disimpulkan dari aturan permainan, bukan terlihat langsung.

### 7.2 Pelacakan bola: TrackNetV3 di GPU
- **Sumber model**: checkpoint resmi [qaz812345/TrackNetV3](https://github.com/qaz812345/TrackNetV3) (lisensi MIT, termasuk checkpoint).
  - Dimuat dengan `torch.load(..., weights_only=True)`, yaitu tensor saja, tanpa kode pickle.
  - File di `poc-ai/vendor/tracknetv3/` (gitignored). Tiap mesin mengunduhnya sekali; caranya di README `poc-ai`.
- **Cara kerja**: 8 frame berurutan + *median background*, resolusi 512×288. Jendela 8 frame tidak tumpang tindih (mode *non-overlap*). Bola = blob heatmap terbesar di atas 0,5.
  - Deteksi tunggal tanpa tetangga dalam 2 frame dibuang (`clean_track`).
  - Hasil per frame disimpan di `<job>/ball_track.json`.
- **Kecepatan**: ±97–109 fps di RTX 3050 laptop, atau ±2,8 menit untuk match 9 menit. Sebagai pembanding, CPU di bagian 3.2: 0,45–2,9 fps.
- **Kualitas**:
  - Dari 40 deteksi acak, ±40 benar bola pada TrackNet, berbanding ±5 pada pelacak warna.
  - Pada rekaman HP (LAV), pelacak warna "menemukan" bola di 92% frame (kulit, baju, pantulan lampu), sehingga hanya ada 3 rally, salah satunya "293 pukulan". TrackNet: 41%.
- **Batasan — bola di setengah court dekat**:
  - Hanya 2–7% deteksi berada di bawah garis net, dan tidak satu pun di 3/8 bawah frame.
  - Di dekat kamera bola besar, cepat, dan blur, sedangkan checkpoint resminya dilatih untuk kok badminton.
  - Bola yang diam atau menggelinding di lantai justru tertangkap.

Percobaan yang **tidak** membantu (agar tidak diulang):

| Percobaan | Hasil |
|---|---|
| Unduh varian 480p *bitrate* tinggi (format 231) | File praktis sama (±42 MB untuk 9 menit). Live C2 hanya tersedia sampai 480p |
| TrackNet pada 2 potongan setengah atas frame yang diperbesar 2× | Deteksi justru turun (pada ambang 0,5: 121 dan 65 vs 481 untuk frame penuh, 62 detik) |
| Ambang heatmap 0,3 (bukan 0,5) | Frame bola bergerak +25%, tetapi total deteksi +80% (kebanyakan objek diam). Belum dipakai |
| Deteksi pukulan dari suara (*onset* audio) | 1.539 onset dalam 9 menit (sorakan, court sebelah), terlalu banyak noise |

### 7.3 Rally & pukulan dari lintasan bola (`shot_detection.py`)
- **Rally**: run bola yang benar-benar terbang, minimal ±15 px dengan kecepatan ≥ 1,5 px/frame. Bola menggelinding atau dipegang tidak dihitung. Run digabung selama jedanya ≤ 3,5 dtk.
- **Pukulan tim jauh (terlihat)**: bola berbelok di jangkauan raket pemain jauh, lalu meninggalkannya menuju kamera.
- **Pukulan tim dekat (disimpulkan)**: bola muncul lagi dari sisi dekat sambil menjauh. Pemukulnya pemain dekat yang segaris dengan arah bola itu.
- **Pukulan yang tidak terlihat sama sekali**: bola wajib melewati net di setiap pukulan, jadi tim A dan B selalu bergantian.
  - Dua pukulan tim yang sama berturut-turut mendapat satu pukulan tim lawan di antaranya.
  - Jeda panjang diisi berpasangan dengan jarak ±1,6 dtk.
  - Pemukulnya pemain tim itu yang paling dekat dengan posisi bola terdekat dalam waktu.
  - Ditandai `detected: "inferred"`; jumlahnya di `result.json → quality.inferredShots`.
- **Teknik**: aturan per pukulan memakai tinggi kontak (tim jauh), pose (pergelangan di atas hidung = *overhead*), posisi di court, waktu terbang, dan seberapa tinggi bola naik. Lob sekarang wajib:
  - naik ke 15% teratas frame atau hilang ke atas, dan
  - terbang ≥ 1,6 dtk.

| Rekaman | Pelacak warna + aturan lama | TrackNet + aturan lama | **TrackNet + `shot_detection.py`** |
|---|---|---|---|
| C2 M3 | 220 pukulan · 19 rally | 195 · 22 · Lob 78 (40%) | **183 · 30 · Lob 5 · 6,1/rally** |
| LAV | 389 · 3 rally (1 rally "293 pukulan") | 166 · 22 · Lob 45 (27%) | **168 · 24 · Lob 7 · 7,0/rally** |

**Validasi (cek visual):**
- **Rally**: di detik 28–80 C2 M3, rally yang ditemukan (30–36, 48–54, 57–61, 71–78) cocok dengan pengamatan manual. Aturan lama melewatkan 48–54 dan 57–61.
- **Pukulan tim jauh**: dari 12 sampel acak, 4 dari 4 yang terlihat langsung benar.
  - Dari 8 pukulan isian, 2 jelas waktunya meleset: saat itu justru pemain dekat yang memukul.
  - Jadi **jumlah** pukulan per tim/pemain cukup wajar, sedangkan **waktu dan teknik pukulan isian hanya perkiraan**.
- **Rally panjang di C2 M3** (192–235 dtk, 29 pukulan): pukulan terus-menerus tanpa poin, kemungkinan pemanasan (skor 0–0). Masih di bawah batas "rally tidak wajar" (> 40 pukulan / > 90 dtk) yang disembunyikan dari momen.

### 7.4 Studio AI lokal & potong live penuh otomatis
- **Lokasi**: `/admin/ai` (menu *Lab → Basecamp AI*, khusus admin, hanya saat `npm run dev`). Prototipe alur *Rekaman AI* admin di [basecamp-ai-deployment-flow.md](basecamp-ai-deployment-flow.md).
- **Alur**: tempel link live, ambil video, kalibrasi sekali, scan jumlah pemain tiap 2 dtk, review potongan match, lalu proses per match.
- **Hasil di live C2** (`BMZvTDYtdYs`, 1:43:36): 7 potongan. Match yang dulu dipotong manual 29:50–39:45 terdeteksi 29:27–38:45.
- **Kecepatan**: scan ±5 menit untuk live 1,5 jam. Proses AI ±5 menit per match 9 menit (bola ±2,8 menit, pemain + render ±2–2,5 menit).

### 7.5 Implikasi & rekomendasi
1. **Yang sudah layak ditampilkan**: jumlah rally, pukulan per tim/pemain, rally terpanjang, dan sebaran teknik kasar. Ini angka agregat per match.
2. **Yang masih perkiraan**: waktu dan teknik pukulan isian. Saran: momen video dan "pukulan terbaik" sebaiknya hanya memakai pukulan yang terlihat langsung (`detected` ≠ `"inferred"`). Ini belum diubah di analyzer.
3. ***Fine-tune* TrackNet untuk bola padel** (dampak terbesar untuk akurasi per pukulan):
   - Label posisi bola di beberapa ribu frame rekaman Basecamp, termasuk bola blur di setengah court dekat.
   - Latih dengan kode training TrackNetV3 (MIT).
   - Validasi *leave-one-match-out* (pelajaran 1.2).
4. **Kamera** (melengkapi 6.1):
   - Kamera lebih tinggi dan *clean feed* 1080p membuat bola di court dekat lebih kecil dan lebih jelas.
   - Frame rate atau *shutter* lebih cepat kemungkinan mengurangi blur; belum diuji.
   - Live YouTube C2 saat ini hanya 480p.

