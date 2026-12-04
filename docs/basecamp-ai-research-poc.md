# Riset & Proof of Concept: Basecamp Video Analytics (`Basecamp AI`)

Dokumen ini merangkum hasil riset model AI, eksekusi lokal pada video pertandingan nyata Basecamp Padel, evaluasi akurasi/waktu proses/*resource*, daftar limitasi teknis, serta rekomendasi arsitektur implementasi untuk pengembangan fitur **Basecamp Video Analytics (`Basecamp AI`)**.

- **Tanggal Riset & PoC**: 4 Desember 2026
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
3. **Hybrid Continuity-Gated Yellow Ball Tracker**: Mengombinasikan *background median subtraction*, *frame-to-frame motion*, filter warna HSV bola kuning-hijau, dan *2-frame continuity gate* (`≤ 130 px`) untuk menolak *false positive* di area penonton/logo sponsor.
4. **Google Gemini Interactions API (`google-genai` SDK, `gemini-3.5-flash-lite`)**: Menerima *frame* pertandingan multimodal + telemetri kuantitatif + daftar 41 Master Teknik DB `PROD` dengan *Structured Output JSON Schema* untuk menghasilkan ringkasan taktis, *playstyle tag*, dan *Draft Catatan Coach* dalam Bahasa Indonesia alami.

---

## 2. Katalog Analytics & Pemetaan ke 41 Master Teknik DB `PROD`

Dari `PROD.coaching_skills` (41 item aktif: 25 `teknik` + 16 `in_game`), berikut kemampuan ekstraksi pada PoC saat ini:

| Scope Riset | Output Analytics yang Dihasilkan PoC | Pemetaan Master Teknik (`PROD.coaching_skills`) | Kesiapan Saat Ini |
|---|---|---|---|
| **1. Player Detection & Tracking** | Posisi 4 pemain stabil (`A1 Kiri`, `A2 Kanan`, `B1 Kiri`, `B2 Kanan`), koordinat awal *Temukan dirimu* (`x, y %`), video overlay + 17-sendi pose | — | **Tinggi (MVP Ready)** — *recall* 79,7% pada 480p *back-glass* |
| **2. Ball Detection & Tracking** | Trajektori bola 2D piksel & proyeksi court meter, *comet trail* pada video, segmentasi `19` rally aktif | — | **Menengah** — `62,5%` *visibility* di `TrackNet` (GPU), `38,8%` di *fast HSV+motion* (CPU) |
| **3. Shot Detection & Classification** | `235` pukulan terdeteksi pada 1 match `09:55`, dikelompokkan ke `15` kelas Master Teknik & `statKey` interaktif UI | `Lob`, `Dejada (drop volley)`, `Forehand`, `Backhand`, `Servis`, `Return servis`, `Block`, `Volley FH`, `Volley BH`, `Backwall FH`, `Backwall BH`, `Passing shot`, `Smash x3 / x4`, `Chiquita`, `Bandeja` | **PoC Heuristik (Perlu Supervised BiLSTM/VLM untuk Produksi)** |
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
   - Pada sampling pose 3 fps dengan jeda oklusi bola > 1,38 detik, sebagian pukulan *groundstroke* tinggi atau jeda oklusi ikut terklasifikasi ke `Lob` (`116` dari `235` pukulan).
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
- **Fase 2 — Akurasi Master Teknik (4–6 minggu)**: Kumpulkan `1.500–2.500` klip pukulan berlabel dari video Basecamp Padel (diverifikasi coach Basecamp menggunakan 25 label `teknik` di `PROD.coaching_skills`), lalu latih model temporal **BiLSTM di atas sekuens pose 30 fps** (mengadopsi arsitektur `efdezfraga-dot/padel-shot-classifier`) + *VLM verification* Gemini untuk pukulan overhead halus (`Bandeja` vs `Víbora` vs `Smash x3/x4`).
- **Fase 3 — Live Analytics & Viral Growth**: Auto-generate *vertical highlight reel* 9:16 ("Bagikan ke IG Story" F5) dan *auto-sync* poin dengan papan skor OBS Basecamp Live.
