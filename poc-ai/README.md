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
