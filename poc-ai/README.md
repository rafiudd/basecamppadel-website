# Basecamp Video Analytics — PoC Pipeline (`poc-ai/`)

Direktori ini berisi skrip riset, benchmark, dan Proof of Concept (PoC) analisis video padel untuk **Basecamp AI**.

> **Keamanan Database**: Pengambilan Master Teknik dari DB `PROD` bersifat **100% read-only**. Seluruh hasil *seeding* PoC hanya ditulis ke DB **`DEV`** (`MONGODB_DB_DEV`) dan Cloudflare R2.

## Struktur Folder
- `scripts/fetch_prod_master_teknik.mjs` — Ekspor *read-only* 41 item aktif `PROD.coaching_skills` ke `configs/master_teknik_prod.json`.
- `scripts/inspect_youtube_match.py` — Pindai keyframe stream YouTube `@Basecamppadelid` untuk mencari batas awal–akhir 1 match.
- `scripts/download_match_clip.py` — Isolasi 1 match tunggal (`29:50–39:45`) dari video `BMZvTDYtdYs`.
- `scripts/calibrate_court.py` — Kalibrasi homografi 12 titik lapangan (`10m × 20m`, error `8,45 cm`).
- `scripts/run_padel_coach_poc.py` — Benchmark 4 sub-model `OmarhAhmed/ai-padel-coach` + pelacakan Two-Stage Zoom `YOLOv8n-Pose` & render video H.264 Tracking + Peta 2D.
- `scripts/shot_and_match_analyzer.py` — Klasifikasi pukulan ke Master Teknik DB `PROD`, ekstraksi *thumbnail*, dan generasi evaluasi taktis + *Draft Catatan Coach* via Google Gemini Interactions API (`google-genai`).
- `scripts/ball_tracknet.py` — Deteksi bola TrackNetV3 di GPU untuk semua frame (30 fps) → `<job>/ball_track.json`. Dipakai `run_padel_coach_poc.py` dalam mode job.
- `scripts/shot_detection.py` — Pukulan & rally dari lintasan bola TrackNet (lihat *Pukulan & rally dari lintasan bola* di bawah). Dipakai analyzer bila `ball_track.json` ada.
- `scripts/job_runner.py`, `scripts/job_common.py` — Menjalankan langkah job Studio AI lokal (`prepare`, `calibrate`, `analyze`, `scan`, `matches`) dan menulis `status.json` + `log.txt`, plus riwayat lama tiap langkah di `runs.json`.
- `scripts/scan_live_matches.py` — Scan live penuh: hitung pemain di lapangan tiap 2 detik untuk memotong per match.
- `scripts/eval_imu_shot_dataset.py` — Benchmark 5 algoritma pada referensi ke-2 (`guillecartes/Padel-Shot-Classification-and-Dataset`).
- `scripts/publish_poc_to_r2_and_dev.mjs` — Upload video & *thumbnail* ke Cloudflare R2 serta *upsert* ke koleksi `DEV.ai_sessions`, `DEV.ai_matches`, `DEV.ai_player_stats`, dan 1 event `finished` di `DEV.events`.

## Cara Mengetes Hasil PoC di Web (Tanpa Perlu Menjalankan Ulang Python)
Data hasil PoC sudah tersedia di **MongoDB `DEV`** dan **Cloudflare R2**, sehingga tim lain cukup `git pull` lalu jalankan:

```bash
# Mode Alur Penuh Basecamp AI (membaca DB DEV)
NEXT_PUBLIC_BASECAMP_AI=1 MONGODB_DB_NAME=DEV npm run dev
# Buka:
# - http://localhost:3000/ai
# - http://localhost:3000/jadwal/poc-basecamp-battle-padel-hubz-c2?tab=rekaman
# - http://localhost:3000/match/poc-M1

# Mode Demo Perbandingan (Data Contoh Desain vs Real AI PoC)
NEXT_PUBLIC_ACCOUNT_DEMO=1 npm run dev
# Buka:
# - http://localhost:3000/ai-demo?source=poc
# - http://localhost:3000/ai-demo/match?source=poc
# - http://localhost:3000/ai-demo/hub?source=poc
# - http://localhost:3000/akun-demo?source=poc
```

## Studio AI Lokal di admin (`/admin/ai`)

Pipeline di bawah bisa dijalankan untuk **rekaman mana pun** langsung dari admin website, di komputer sendiri (belum ada cloud GPU):

```powershell
npm run dev
# login admin, buka http://localhost:3000/admin/ai  (menu "Lab → Basecamp AI", hanya muncul saat npm run dev)
```

**Live penuh (banyak match)**, alur utama:
1. **Analisis baru → Live penuh**: link YouTube live (VOD, bukan yang masih siaran) atau path file video lokal, judul/venue/court.
2. **Ambil video live penuh**: seluruh video diunduh ke `poc-ai/jobs/<id>/raw/match.mp4` (file lokal dipakai langsung, tidak disalin) + frame referensi.
   - Resolusi dipilih lewat dropdown **Resolusi** di langkah ini: maks 1080p (default), 720p, atau 480p. Yang diambil adalah resolusi tertinggi yang ada sampai pilihan itu (`downloadMaxHeight`, H.264 diutamakan, AV1 dihindari), dan **semua langkah menganalisis di resolusi yang sama** (`maxHeight`): kalibrasi, scan, tracking, dan video Tracking yang dihasilkan. Untuk file lokal pilihan ini hanya batas resolusi analisis.
   - Ambang piksel tetap berlaku di resolusi mana pun: ambang pemain/bola mengikuti ukuran lapangan dari kalibrasi (`derive_geometry`), ambang kecepatan bola di `shot_detection.py` mengikuti lebar frame (dirancang untuk lebar 854). Dicek pada 2 menit yang sama dari live LAV: 480p dan 1080p menemukan 6 rally yang sama persis; 1080p melihat bola di sedikit lebih banyak frame (1411 vs 1340).
   - **Ambil ulang** dengan resolusi lain: video live yang sudah terunduh di resolusi itu tidak diunduh lagi, titik kalibrasi diskalakan ke ukuran baru dan kalibrasi dihitung ulang otomatis. Scan dan potongan match perlu dibuat ulang.
   - Ukuran live 2 jam: ±0,5 GB (480p) sampai ±2 GB (1080p). Job lama (sebelum 9 Des) masih analisis 480p sampai diambil ulang.
3. **Kalibrasi**: sekali untuk seluruh live (kamera court statis), dipakai semua match. Tombol **Kalibrasi** membuka editor layar penuh: scroll = zoom di posisi kursor, seret area kosong = geser, seret titik = pindah, panah = geser titik 1 px (Shift 10), klik titik di daftar = zoom ke titik itu, garis merah batas bawah bisa diseret; **Simpan kalibrasi** ada di editor. Frame default diambil di ±25% durasi (maks menit 10); kalau yang tampil kartu judul, replay atau close-up, klik **Pilih frame lain** dan geser slider ke saat lapangan terlihat penuh (`download_match_clip.py --job <dir> --ref-frame <detik>`). Titik yang sudah ditandai tetap dipakai.
4. **Scan match** (`scripts/scan_live_matches.py`): tiap 2 detik YOLOv8n-Pose menghitung pemain di sisi dekat & jauh lapangan → `scan.json` + thumbnail per menit. Live 1,5 jam ±5 menit di RTX 3050.
5. **Review potongan match**: timeline jumlah pemain, potongan otomatis (`detectLiveSegments` di `src/lib/aiLocal.ts`: min. pemain terlihat, penghalus, jeda masih 1 match, *lapangan kosong = ganti match*, durasi minimal). Ambang bisa digeser tanpa scan ulang; potongan bisa diubah dari posisi video (⇤/⇥), dibelah, digabung, dihapus, ditambah; isi nama pemain & skor resmi per match.
6. **Potong & proses**: tiap potongan jadi job match `<id>-m<n>` (kalibrasi disalin), lalu dipotong → dianalisis satu per satu (langkah `matches` di `job_runner.py`). Hasil tiap match dibuka di `/ai-demo/match?source=job&job=<id>-m<n>`.

Isi **Proses AI** per match (match ±9 menit, RTX 3050 laptop 4 GB; total ±5 menit di 480p, ±10–11 menit di 1080p):

| Tahap | Script | Hasil | Waktu 480p | Waktu 1080p |
|---|---|---|---|---|
| Bola | `ball_tracknet.py` (dipanggil `run_padel_coach_poc.py`) | `ball_track.json`: posisi bola tiap frame | ±2,8 menit (±100 fps) | ±4,7 menit (±57 fps, decode 1080p) |
| Pemain + peta 2D | `run_padel_coach_poc.py` | `tracks.json` (pemain 3 fps, pose, posisi court) + video Peta 2D (854×480, 15 fps) | ±2 menit | ±2,3 menit |
| Render video Tracking | `run_padel_coach_poc.py` → `render_tracking_video` | `media/match_tracking.mp4` di resolusi & fps asli video; pemain diinterpolasi di antara sampel pose, bola per frame | ±1 menit | ±3,2 menit (±85 fps) |
| Pukulan & rally | `shot_detection.py` via `shot_and_match_analyzer.py` | rally, pukulan per pemain, teknik Master Teknik | detik | detik |
| Ringkasan | `shot_and_match_analyzer.py` (+ Gemini bila ada key) | `result.json` + thumbnail (960×540 dari sumber ≥720p), peringatan kualitas di `quality.warnings` | detik | detik |

Video ditulis langsung ke encoder H.264 (tanpa file perantara `mp4v` yang dulu membuat gambar kotak-kotak). Encoder: NVENC bila driver NVIDIA ≥ 610 (jauh lebih cepat di 1080p), selain itu libx264 (`job_common.h264_args`, `POC_ENCODER=cpu` memaksa libx264). Driver RTX 3050 di laptop uji (572.70) belum cukup, jadi angka di atas memakai libx264. Memotong match 1080p ±8× kecepatan putar; scan live 1080p ±16× durasi video (live 2 jam ±7–8 menit).

Diuji di live Padel Hubz C2 `BMZvTDYtdYs` (1:43:36): scan menemukan 7 potongan; match yang dulu dipotong manual 29:50–39:45 terdeteksi 29:27–38:45.

**Satu match**: sama, tapi menit mulai–selesai diisi di form dan langsung **Proses AI** setelah kalibrasi.

Catatan:
- Isi **skor resmi** bila tahu: AI belum bisa membaca skor; tanpa ini skor hanya tebakan dari rally.
- Progress tiap langkah menampilkan kecepatan (unduh MB/s, potong & scan dibanding durasi video, TrackNet/tracking fps), lama berjalan, dan perkiraan sisa waktu dari laju ±2 menit terakhir (`speed`, `etaSec` di `status.json`; untuk proses per match juga sisa waktu match yang sedang jalan).
- Setiap langkah yang selesai atau gagal dicatat di `runs.json` (maks 50 terakhir): total waktu, panjang video, dan rincian per tahap (Proses AI: bola TrackNet, pemain & peta 2D, render video tracking, muat model & simpan, analisis pukulan; proses per match: waktu tiap match). Studio menampilkan waktu terakhir di judul tiap langkah dan daftar lengkapnya di **Riwayat waktu proses**. Langkah yang dibatalkan tidak tercatat.
- Semua ambang piksel (crop lapangan jauh, filter tinggi pemain, deteksi bola, lob, dll.) dihitung dari kalibrasi (`scripts/job_common.py → derive_geometry`), tidak lagi angka tetap kamera C2.
- Semua hasil hanya di folder `poc-ai/jobs/` (gitignored). **Tidak ada yang ditulis ke Supabase, MongoDB atau R2.** Halaman dan API-nya (`/api/ai-local/*`, khusus admin) hanya hidup saat `npm run dev`, karena menjalankan proses Python di mesin.

Setup Python sekali saja (Windows, dari folder project, Python 3.10–3.12):
```powershell
py -3.11 -m venv poc-ai\.venv
poc-ai\.venv\Scripts\python -m pip install --upgrade pip
poc-ai\.venv\Scripts\python -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu124   # GPU NVIDIA
poc-ai\.venv\Scripts\python -m pip install -r poc-ai\requirements.txt
```
**Model bola TrackNetV3** (sekali, manual): unduh `TrackNetV3_ckpts.zip` dari link *checkpoints* di README [qaz812345/TrackNetV3](https://github.com/qaz812345/TrackNetV3) (lisensi MIT, termasuk checkpoint), lalu taruh `TrackNet_best.pt` (dan `InpaintNet_best.pt`) di `poc-ai/vendor/tracknetv3/`. Tanpa file ini bola memakai pelacak warna lama (`POC_BALL=color` memaksanya), yang banyak salah deteksi: kulit, baju, raket, dan bola yang dipegang antar poin. Diuji di klip C2 dan rekaman HP (LAV): ±40/40 deteksi acak TrackNet benar bola, pelacak warna ±5/40. Kecepatan ±100 frame/detik di RTX 3050. Checkpoint resminya dilatih untuk kok badminton; untuk bola padel bisa di-*fine-tune* dengan frame berlabel bila perlu (`scripts/ball_tracknet.py`).

**Pukulan & rally dari lintasan bola** (`scripts/shot_detection.py`, dipakai analyzer bila `<job>/ball_track.json` ada):
- *Rally* = run bola yang benar-benar terbang (bukan bola menggelinding/dipegang), digabung selama jedanya ≤ 3,5 dtk.
- *Pukulan tim jauh* terlihat langsung: bola berbelok di jangkauan raket pemain jauh lalu menuju kamera.
- *Pukulan tim dekat* hampir tidak pernah terlihat. Di setengah court dekat, bola besar, cepat, dan blur; TrackNet versi badminton tidak menangkapnya. Jadi pukulan ini disimpulkan dari bola yang muncul lagi sambil menjauh.
- *Pukulan yang tidak terlihat sama sekali* diisi dengan aturan padel: tim selalu bergantian. Isian ini memakai jarak antar-pukulan ±1,6 dtk dan ditandai `detected: "inferred"`; jumlahnya ada di `quality.inferredShots`.
- Hasil di dua rekaman uji (C2 M3 dan LAV): ±6–7 pukulan/rally, ±55% pukulan hasil isian, dan Lob turun dari 27–40% ke 3–4%. Rally di detik 28–80 C2 M3 cocok dengan cek manual (30–36, 48–54, 57–61, 71–78).
- Teknik untuk pukulan isian hanya perkiraan (posisi & pose pemain). Untuk akurasi per pukulan perlu *fine-tune* TrackNet dengan frame padel berlabel, terutama bola di court dekat.

Debug: `python poc-ai/scripts/shot_detection.py --job poc-ai/jobs/<id> --sheet out.jpg [--team A|B] [--teknik Lob]`.

Model `yolov8n-pose.pt` diunduh otomatis ke `poc-ai/vendor/` saat proses pertama. Tambahkan `GEMINI_API_KEY` di `.env.local` untuk catatan coach dari Gemini (tanpa key: catatan template).

Tiap script juga bisa dijalankan manual dengan `--job poc-ai/jobs/<id>`; tanpa `--job` semuanya tetap menjalankan PoC asli (video `BMZvTDYtdYs`).

## Cara Menjalankan Ulang Pipeline AI dari Awal (Opsional)
1. Siapkan Python 3.12 virtual environment di `poc-ai/.venv` dan pasang dependensi:
   ```bash
   python3 -m venv poc-ai/.venv
   poc-ai/.venv/bin/pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
   poc-ai/.venv/bin/pip install ultralytics supervision opencv-python-headless huggingface_hub imageio-ffmpeg "google-genai>=3.5.0" pydantic pandas scikit-learn scipy psutil parse pims yt-dlp
   ```
2. Pastikan `.env` memiliki `MONGODB_URI`, `MONGODB_DB_DEV`, `R2_*`, `NEXT_PUBLIC_R2_PUBLIC_URL`, dan `.env.local` memiliki `GEMINI_API_KEY`.
3. Jalankan urutan skrip:
   ```bash
   node --env-file=.env poc-ai/scripts/fetch_prod_master_teknik.mjs
   poc-ai/.venv/bin/python poc-ai/scripts/download_match_clip.py
   poc-ai/.venv/bin/python poc-ai/scripts/calibrate_court.py
   poc-ai/.venv/bin/python poc-ai/scripts/run_padel_coach_poc.py
   poc-ai/.venv/bin/python poc-ai/scripts/shot_and_match_analyzer.py
   node --env-file=.env poc-ai/scripts/publish_poc_to_r2_and_dev.mjs
   ```
