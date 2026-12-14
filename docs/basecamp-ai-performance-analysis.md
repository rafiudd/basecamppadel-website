# Basecamp AI — AI-Generated Performance Analysis (`DEV-850`)

Dokumen ini membahas riset, arsitektur, cara kerja, konfigurasi environment, hasil uji Proof of Concept (PoC), evaluasi, limitasi, serta rekomendasi implementasi untuk komponen **AI-Generated Performance Analysis** pada fitur **Basecamp Video Analytics (`Basecamp AI`)**.

- **Tiket Jira**: `DEV-850` (Subtask dari `DEV-843` — Riset & PoC Basecamp Video Analytics)
- **Implementasi PoC**: [poc-ai/scripts/shot_and_match_analyzer.py](../poc-ai/scripts/shot_and_match_analyzer.py)
- **Contoh Output Nyata**: [src/data/poc-ai-result.json](../src/data/poc-ai-result.json)
- **Dokumen Induk Riset**: [docs/basecamp-ai-research-poc.md](./basecamp-ai-research-poc.md)

---

## Ringkasan Kondisi Saat Ini (*As-Is*)

**Status saat ini:** **Sudah terintegrasi otomatis pada alur input video admin di Studio AI Lokal (`/admin/ai`, hanya saat `npm run dev`)**, namun **belum aktif di server online/produksi** (belum ada Cloud GPU worker, dan hasil lokal belum ditulis ke MongoDB maupun Cloudflare R2; akses ke DB `PROD` murni *read-only* untuk daftar Master Teknik).

**Cara kerja ringkas saat admin input video di `/admin/ai` (lokal):**
1. **Input & Persiapan Video** — Admin memasukkan link YouTube live (VOD) atau path file video lokal di `/admin/ai` ([src/app/admin/ai/page.tsx](../src/app/admin/ai/page.tsx)), melakukan kalibrasi lapangan, lalu klik **Proses AI** (baik untuk 1 match maupun banyak match hasil potongan live).
2. **Tahap `analyze` di `job_runner.py`** — Backend lokal (`/api/ai-local/*`) menjalankan [poc-ai/scripts/job_runner.py](../poc-ai/scripts/job_runner.py) dalam 2 fase otomatis:
   - **`0%–90%` (Computer Vision)** — `run_padel_coach_poc.py` (+ `ball_tracknet.py`) melacak 4 pemain, pose, bola, jarak lari, zona net/deadzone/belakang, dan merender video Tracking + Peta 2D.
   - **`90%–100%` (Pukulan & Gemini AI)** — `shot_and_match_analyzer.py` menghitung rally & pukulan (`shot_detection.py`), mengagregasi statistik tim & 4 pemain, menggabungkannya dengan **41 Master Teknik DB `PROD`** + **2 thumbnail frame match**, lalu memanggil **Google Gemini Interactions API** (`gemini-3.5-flash-lite`, ~5 detik/match). Jika `GEMINI_API_KEY` tidak ada atau API gagal, sistem otomatis turun ke **template deterministik** tanpa membuat job gagal.
3. **Output & Preview UI** — Hasil Gemini (`match_summary_id`, `playstyle_tag`, `coach_note` sebagai *Draft Catatan Coach*, dan `recommended_drills`) disimpan ke `poc-ai/jobs/<id>/result.json` dan langsung bisa dilihat di `/ai-demo/match?source=job&job=<id>`.

**Yang belum berjalan di server online (produksi):**
- Halaman `/admin/ai` otomatis nonaktif saat deploy (`AI_LOCAL_STUDIO = false`) karena server web belum terhubung ke GPU worker.
- Belum ada alur publish otomatis hasil `/admin/ai` ke MongoDB (`ai_sessions`, `ai_matches`, `ai_player_claims`) & Cloudflare R2, serta belum ada UI review/edit *Draft Catatan Coach* sebelum masuk ke rapor pemain.

| Aspek | Kondisi Saat Ini (*As-Is*) | Belum Ada (Target Produksi) |
|---|---|---|
| **Trigger Admin** | Otomatis jalan saat admin klik **Proses AI** di `/admin/ai` (khusus `npm run dev`) | Input video di admin produksi → masuk job queue → diproses Cloud GPU worker |
| **AI Model** | Gemini API (`gemini-3.5-flash-lite` + fallback model & template) | Prompt *quality-aware* (`inferredShots`) & VLM verifikasi klip overhead |
| **Penyimpanan** | File lokal `poc-ai/jobs/<id>/result.json` & contoh PoC di DB `DEV` | Simpan permanen di `PROD` (`ai_matches` & `ai_player_claims`) + media di R2 |
| **Alur Coach** | Tampil sebagai draft otomatis (`noteByCoach: false`) | UI Approve/Edit oleh Coach Basecamp sebelum masuk rapor pemain |

---

## 1. Tujuan & Posisi di Pipeline Basecamp AI

Dalam pipeline `DEV-843`, lima tahap pertama (*Player Detection & Tracking*, *Ball Tracking*, *Shot Detection & Classification*, *Player Movement Analysis*, dan *Match Statistics*) menghasilkan **data kuantitatif mentah** dari *computer vision* (koordinat, jarak tempuh, persentase zona, jumlah pukulan per teknik, dan daftar rally).

Tahap ke-6 (**AI-Generated Performance Analysis**) berperan sebagai **lapisan interpretasi generatif (LLM / VLM)** yang mengubah angka-angka tersebut menjadi **insight performa yang mudah dipahami pemain dan siap ditinjau oleh coach**, meliputi:

1. **Ringkasan Taktis Pertandingan (`match_summary_id`)** — narasi 2–3 kalimat tentang alur permainan kedua tim.
2. **Label Gaya Bermain (`playstyle_tag`)** — *badge* singkat 2–3 kata per pemain (contoh: *"Raja net agresif"*, *"Pengatur tempo lob"*).
3. **Draft Catatan Coach (`coach_note`)** — evaluasi personal 2–3 kalimat dalam Bahasa Indonesia santai khas coach Basecamp yang mengutip fakta angka pemain dan memberi 1 saran taktis konkret.
4. **Rekomendasi Latihan (`recommended_drills`)** — 2 fokus latihan yang mengacu langsung ke daftar resmi **41 Master Teknik Basecamp Padel** (`PROD.coaching_skills`).

---

## 2. Arsitektur & Cara Kerja

Komponen ini dijalankan di tahap akhir analisis match pada `poc-ai/scripts/shot_and_match_analyzer.py` melalui fungsi `generate_gemini_analysis()`.

```mermaid
flowchart LR
    CV["Data CV Match\n(tracks.json + ball_track.json\n+ shot_detection.py)"] --> AGG["Agregasi Metrik\n- team_stats (8 baris)\n- player_metrics (4 slot)\n- rating & heatmap"]
    MT["Master Teknik PROD\n(master_teknik_prod.json\n25 teknik + 16 in_game)"] --> PROMPT["Penyusunan Prompt\n& Payload Multimodal"]
    VID["Video Match MP4"] --> THUMB["Ekstraksi Keyframe\n(maks. 2 thumbnail JPEG\ndicrop di atas bar OBS)"] --> PROMPT
    AGG --> PROMPT
    PROMPT --> API["Google Gemini Interactions API\n(google-genai SDK)\nStructured Output JSON Schema"]
    API -- "Sukses" --> PARSE["Validasi Pydantic\n(MatchAiAnalysisSchema)"]
    API -- "Gagal / Tanpa API Key" --> FB["Deterministic Template Fallback"]
    PARSE --> OUT["Output JSON\n(result.json / poc-ai-result.json)"]
    FB --> OUT
    OUT --> UI["UI Basecamp AI\n(Temukan dirimu, MatchView,\nStatistik AI, Draft Coach)"]
```

### Alur Langkah demi Langkah

1. **Agregasi Telemetri Kuantitatif**
   - Menghitung metrik per pemain (`slot 0..3`): jarak tempuh (`distance_m`), distribusi zona (`net_pct`, `deadzone_pct`, `back_pct`, zona dominan), total pukulan, *winners*, *AI Rating* (`0.0–10.0`), dan 6 pukulan teratas (`top_shots`).
   - Menyusun 8 baris perbandingan tim (`stats_rows`): poin rally menang, smash, volley & dejada, bandeja & víbora, lob, kaca (backwall & bajada), groundstroke, dan rally panjang (≥ 8 pukulan).
2. **Pembacaan Referensi Master Teknik (`PROD` Read-Only)**
   - Memuat `poc-ai/configs/master_teknik_prod.json` (hasil ekspor *read-only* dari `PROD.coaching_skills`: 25 item `teknik` + 16 item `in_game`) agar istilah teknik dan rekomendasi latihan yang dihasilkan AI **100% konsisten dengan kurikulum Basecamp Padel**.
3. **Pengambilan Konteks Visual (Multimodal)**
   - Mengambil maksimal **2 thumbnail momen kunci** (`clip_01.jpg`, `clip_02.jpg`) yang sudah di-*crop* di atas bar scoreboard OBS, lalu di-encode ke Base64 (`image/jpeg`) dan dilampirkan bersama prompt teks.
4. **Inferensi Terstruktur ke Gemini Interactions API**
   - Memanggil `client.interactions.create(...)` dengan `response_format` bertipe `application/json` dan JSON Schema dari Pydantic (`MatchAiAnalysisSchema`), serta `store=False` (tidak menyimpan riwayat percakapan di server API).
   - Menggunakan urutan **model fallback** otomatis jika terjadi *rate limit* atau *service unavailable* (`503`):
     1. `gemini-3.5-flash-lite` (utama — paling cepat & murah)
     2. `gemini-4-carbon` (cadangan 1)
     3. `gemini-4-hydrogen` (cadangan 2)
5. **Validasi & Fallback Deterministik**
   - Respons divalidasi ketat dengan `MatchAiAnalysisSchema.model_validate_json(...)`.
   - Jika `GEMINI_API_KEY` tidak diatur atau seluruh model gagal merespons, pipeline **tidak crash** — sistem otomatis memakai **template deterministik** berbasis angka `top_shots`, `distance_m`, dan `net_pct`, dengan status metadata `{"status": "fallback"}`.
6. **Pemetaan ke Kontrak UI**
   - Hasil analisis disimpan di `geminiAnalysis` (`tacticalSummary`, `playerInsights`, `meta`) sekaligus dipetakan ke kontrak UI:
     - `uiContract.session.matches[].players[].tag` ← `playstyle_tag` (tampil di tab *Rekaman & Analisis* / *Temukan dirimu*)
     - `uiContract.match.me.tag` ← `playstyle_tag`
     - `uiContract.match.me.note` ← `coach_note` dengan flag `noteByCoach: false` (penanda bahwa catatan masih berupa draft AI, belum ditinjau coach)

---

## 3. Detail Peran Gemini: Input → Proses → Output

Bagian ini menjelaskan secara rinci apa yang **masuk ke Gemini**, bagaimana **proses di dalam `generate_gemini_analysis()`**, dan apa **output mentah maupun hasil pemetaannya ke UI**.

### 3.1 INPUT ke Gemini (Multimodal Payload)

Gemini menerima array `inputs` yang berisi **hingga 2 part gambar** (`image/jpeg` Base64) + **1 part teks** (`prompt_text`):

```json
[
  { "type": "image", "mime_type": "image/jpeg", "data": "<base64 clip_01.jpg>" },
  { "type": "image", "mime_type": "image/jpeg", "data": "<base64 clip_02.jpg>" },
  { "type": "text", "text": "<prompt_text>" }
]
```

Di dalam `<prompt_text>`, terdapat **4 blok data** yang disuntikkan:

1. **Persona & Aturan Gaya Bahasa**:
   - Berperan sebagai *Head Coach Padel di Basecamp Padel Indonesia*.
   - Bahasa Indonesia santai, tajam, suportif, khas coach di lapangan (pakai kata *"kamu"*, hindari bahasa terjemahan kaku).
2. **Daftar Resmi 41 Master Teknik (`PROD.coaching_skills`)**:
   - `Teknik Pukulan` (25 item, mis. `Forehand`, `Backhand`, `Lob`, `Volley FH`, `Volley BH`, `Bandeja`, `Víbora`, `Smash x3 / x4`, `Backwall FH`, `Chiquita`, dll.).
   - `Aspek In-Game` (16 item, mis. `Positioning`, `Footwork / split-step`, `Transisi nyerang ↔ bertahan`, `Baca permainan lawan`, `Pemilihan pukulan`, dll.).
3. **Statistik Tim (`team_stats` — 8 baris)**:
   ```json
   [
     { "key": "points", "label": "Poin rally menang", "a": 10, "b": 9 },
     { "key": "smash", "label": "Smash (Datar & x3/x4)", "a": 2, "b": 0 },
     { "key": "volley", "label": "Volley & Dejada di net", "a": 24, "b": 23 },
     { "key": "bandeja", "label": "Bandeja & Víbora", "a": 1, "b": 0 },
     { "key": "lob", "label": "Lob", "a": 30, "b": 86 },
     { "key": "wall", "label": "Kaca (Backwall & Bajada)", "a": 1, "b": 4 },
     { "key": "groundstroke", "label": "Forehand & Backhand", "a": 36, "b": 10 },
     { "key": "rally", "label": "Rally panjang (≥8 pukulan)", "a": 4, "b": 5 }
   ]
   ```
4. **Data Kuantitatif 4 Pemain (`player_metrics` — slot 0..3)**:
   ```json
   {
     "slot": 0,
     "id": "poc-p1",
     "name": "Pemain A1 (#5 Abu)",
     "short_name": "Pemain A1",
     "team": "A",
     "position": "kiri",
     "start_x": 16.4,
     "start_y": 21.7,
     "distance_m": 274,
     "net_pct": 38,
     "deadzone_pct": 43,
     "back_pct": 19,
     "dominant_zone_label": "area depan net kiri",
     "dominant_zone_pct": 41,
     "total_shots": 68,
     "winners": 3,
     "rating": 8.8,
     "top_shots": [["Forehand", 18], ["Lob", 15], ["Dejada (drop volley)", 12]],
     "heatmap_spots": [{ "x": 30, "y": 61, "weight": 0.9 }]
   }
   ```
5. **2 Frame Thumbnail Match (`clip_01.jpg`, `clip_02.jpg`)**:
   - Diambil dari momen kunci video, sudah di-*crop* di atas bar scoreboard OBS (`480×270` atau `960×540` JPEG quality 85) untuk memberi konteks visual kondisi lapangan & dinamika match.

---

### 3.2 PROSES di dalam Gemini (`generate_gemini_analysis()`)

1. **Pengecekan API Key**: `load_env_key()` mencari `GEMINI_API_KEY` (urutan: OS env → `.env.local` → `.env`). Jika tidak ada, langsung lompat ke **Step 5 (Fallback Deterministik)**.
2. **Pemanggilan Interactions API dengan Structured Output**:
   ```python
   interaction = client.interactions.create(
       model=model_id,
       input=inputs,
       response_format={
           "type": "text",
           "mime_type": "application/json",
           "schema": MatchAiAnalysisSchema.model_json_schema(),
       },
       store=False,
   )
   ```
   - `response_format` memaksa Gemini mengembalikan JSON valid sesuai schema Pydantic (`MatchAiAnalysisSchema`) tanpa teks pembuka/penutup markdown.
   - `store=False` menjaga privasi data match agar tidak disimpan sebagai riwayat di sisi server API.
3. **Model Fallback Chain (Resilience)**:
   - Sistem mencoba berurutan: `gemini-3.5-flash-lite` → `gemini-4-carbon` → `gemini-4-hydrogen` (jeda `1 detik` antar percobaan jika terjadi timeout / `429` / `503`).
4. **Validasi Schema**:
   - `MatchAiAnalysisSchema.model_validate_json(interaction.output_text)` memverifikasi tipe data (`match_summary_id: str`, `players: List[PlayerAiCoachingInsight]` dengan `slot_index`, `playstyle_tag`, `coach_note`, `recommended_drills`).
   - Mencatat metadata eksekusi (`status`, `model_used`, `latency_sec`, `multimodal_frames_attached`).
5. **Deterministic Template Fallback (Jika API Key Kosong / Semua Model Gagal)**:
   - Menyusun `playstyle_tag` berbasis ambang (`"Raja net"` jika `net_pct >= 35`, selain itu `"Jago back wall"`).
   - Menyusun `coach_note` & `recommended_drills` dari template menggunakan `top_shots[0]`, `total_shots`, `distance_m`, dan `net_pct`, dengan status metadata `{"status": "fallback", "error": "..."}`.

---

### 3.3 OUTPUT dari Gemini & Pemetaannya ke Sistem / UI

#### A. Output Mentah dari Gemini (`MatchAiAnalysisSchema`) + Metadata
```json
{
  "meta": {
    "status": "success",
    "model_used": "gemini-3.5-flash-lite",
    "latency_sec": 5.17,
    "multimodal_frames_attached": 2
  },
  "tacticalSummary": "Ringkasan taktis 2–3 kalimat tentang jalannya match...",
  "playerInsights": [
    {
      "slot_index": 0,
      "playstyle_tag": "Raja net agresif",
      "coach_note": "2–3 kalimat padat menyebut angka/fakta main + 1 saran taktis sesuai Master Teknik",
      "recommended_drills": ["Volley FH", "Positioning"]
    }
  ]
}
```

#### B. Pemetaan Output Gemini ke File Hasil & Kontrak UI
| Field Output Gemini | Disimpan di `result.json` | Dipakai di Komponen UI |
|---|---|---|
| `match_summary_id` | `geminiAnalysis.tacticalSummary` | Ringkasan taktis match (siap untuk header/summary match & laporan admin) |
| `players[i].playstyle_tag` | `geminiAnalysis.playerInsights[i].playstyle_tag` & `uiContract.session.matches[0].players[i].tag` & `uiContract.match.me.tag` | Badge gaya main pada kartu pemain di *Temukan dirimu* (`/ai-demo`) dan halaman detail match (`/ai-demo/match`) |
| `players[i].coach_note` | `geminiAnalysis.playerInsights[i].coach_note` & `uiContract.match.me.note` (`noteByCoach: false`) | Kartu **Draft Catatan Coach** di halaman detail match (`/ai-demo/match`) sebelum ditinjau/diedit coach |
| `players[i].recommended_drills` | `geminiAnalysis.playerInsights[i].recommended_drills` | Rekomendasi fokus latihan berbasis 41 Master Teknik (siap dihubungkan ke menu latihan / rapor pemain) |
| `gemini_meta` | `geminiAnalysis.meta` | Audit & monitoring (`status: success/fallback`, `model_used`, `latency_sec`, jumlah frame) |

---

## 4. Hasil Uji PoC pada Video Basecamp Padel

Diujikan pada video nyata **[Basecamp Padel Battle At Padel Hubz C2](https://www.youtube.com/watch?v=BMZvTDYtdYs)** (isolasi 1 match penuh `29:50–39:45`, durasi `09:55`).

**Metadata Eksekusi (`src/data/poc-ai-result.json`):**
- **Status**: `success`
- **Model Terpakai**: `gemini-3.5-flash-lite`
- **Latensi**: `5,17 detik` (untuk 1 match penuh berisi 4 pemain)
- **Frame Multimodal Terlampir**: `2` gambar JPEG

**Contoh Output Nyata yang Dihasilkan:**
- **`tacticalSummary`**:
  > *"Pertandingan ini diwarnai duel reli panjang dengan dominasi penggunaan lob yang masif dari tim B untuk meredam tekanan lawan. Tim A tampil agresif di depan net lewat variasi volley dan groundstroke yang tajam, meski akhirnya kedua tim harus bekerja ekstra keras dalam transisi bertahan."*
- **Contoh `playerInsights` (Slot 0 — Pemain A1)**:
  - `playstyle_tag`: **`Raja net agresif`**
  - `coach_note`: *"Kamu sangat aktif menekan di area depan net dengan total 68 pukulan dan rating impresif 8.8. Sayangnya, persentase deadzone kamu masih di angka 43 persen yang bisa dimanfaatkan lawan. Coba tingkatkan lagi konsistensi penguasaan area lewat latihan Positioning agar transisi nyerang bertahan makin solid."*
  - `recommended_drills`: `["Volley FH", "Positioning"]`
- **Contoh `playerInsights` (Slot 2 — Pemain B1)**:
  - `playstyle_tag`: **`Pengatur tempo lob`**
  - `coach_note`: *"Kamu jadi motor penggerak tim B dengan mencatatkan 53 lob dari total 73 pukulan serta jarak tempuh mencapai 430 meter. Permainan sabar kamu efektif memecah konsentrasi lawan, namun perlu variasi serangan agar tidak mudah terbaca. Asah ketajaman pukulan melalui menu Pemilihan pukulan saat rally panjang."*
  - `recommended_drills`: `["Lob", "Pemilihan pukulan"]`

---

## 5. Evaluasi Akurasi, Processing Time & Resource

| Aspek | Hasil Pengukuran / Evaluasi | Catatan |
|---|---|---|
| **Processing Time (Latensi)** | **5,17 detik / match** (estimasi 5–8 detik untuk match 30 menit) | Jauh lebih cepat dibanding tahap CV (5–11 menit); tidak menjadi *bottleneck* pipeline |
| **Kebutuhan Resource Lokal** | **0 GPU / VRAM** (Serverless API, RAM minimal) | Hanya membutuhkan koneksi HTTPS ke Gemini API |
| **Estimasi Biaya** | **< \$0,01 / match** | Sangat ekonomis untuk skala produksi (1 request multimodal per match untuk 4 pemain sekaligus) |
| **Validitas Format Output** | **100% valid JSON Schema** | Dijamin oleh `response_format` JSON Schema + validasi Pydantic |
| **Kualitas Bahasa & Konteks** | **Tinggi (Production Ready)** | Bahasa Indonesia natural, tone suportif khas coach, istilah latihan cocok 100% dengan 41 Master Teknik |
| **Akurasi Faktual** | **Bergantung pada akurasi data CV** | Narasi setia pada input JSON; jika input CV meleset (mis. Lob terlalu banyak pada pelacak lama), narasi ikut mengutip angka tersebut |

---

## 6. Limitasi & Risiko yang Ditemukan

1. **Ketergantungan Kualitas Input CV (*Garbage In, Garbage Out*)**
   - Pada pipeline TrackNetV3 saat ini, ±55% pukulan (khususnya tim di sisi dekat kamera) berstatus `detected: "inferred"` (disimpulkan dari aturan bergantian). Jika jumlah pukulan *inferred* tinggi, narasi teknik pukulan spesifik untuk pemain sisi dekat berisiko kurang presisi.
   - Metrik jarak tempuh pemain sisi jauh cenderung sedikit lebih tinggi akibat perspektif kamera rendah (*depth jitter*).
2. **Belum Mengetahui Skor Resmi & Error vs Winner Secara Pasti**
   - Tanpa input skor resmi dari OBS/admin (`officialScore`), AI hanya melihat estimasi poin rally dan tidak tahu apakah poin berakhir karena *winner* bersih atau *unforced error* (kena kaca/net).
3. **Risiko *Hallucination* & Over-Claiming**
   - Model generatif berpotensi menyimpulkan sebab-akibat taktis (mis. "lawan kelelahan" atau "komunikasi kurang") yang tidak benar-benar terlihat dari 2 thumbnail saja.
4. **Identitas Pemain Belum Terhubung Otomatis**
   - Saat inferensi, AI hanya mengenal `slot_index` (`Pemain A1..B2`) kecuali nama pemain diisi manual di Studio AI lokal atau setelah pemain melakukan klaim di alur *"Temukan dirimu"*.

---

## 7. Kebutuhan Environment Variables (`.env` / `.env.local`)

Berikut daftar lengkap *environment variables* yang terkait dengan komponen **AI-Generated Performance Analysis** beserta pipeline pendukungnya.

### 7.1 Wajib untuk AI-Generated Performance Analysis
| Variable | Wajib? | Lokasi | Deskripsi |
|---|---|---|---|
| `GEMINI_API_KEY` | **Ya** (untuk output Gemini) | `.env.local` atau `.env` | API Key Google Gemini untuk `google-genai` Interactions API. Jika kosong, sistem otomatis turun ke *template fallback* tanpa error. |

> **Urutan pembacaan `GEMINI_API_KEY`** di `shot_and_match_analyzer.py` (`load_env_key()`):
> 1. Environment variable OS (`os.environ["GEMINI_API_KEY"]`)
> 2. File `.env.local` di root repo
> 3. File `.env` di root repo

### 7.2 Opsional — Override Pipeline Lokal (Python / Studio AI `/admin/ai`)
| Variable | Default | Deskripsi |
|---|---|---|
| `POC_PYTHON` | `poc-ai/.venv/...` | Path custom binary Python untuk menjalankan job dari Next.js `/api/ai-local/*`. |
| `POC_DEVICE` | Auto (`cuda` jika ada GPU, else `cpu`) | Memaksa device PyTorch (mis. `cpu` atau `cuda:0`). |
| `POC_ENCODER` | Auto (`h264_nvenc` jika driver ≥ 610, else `libx264`) | Isi `cpu` untuk memaksa encoding video `libx264`. |
| `POC_BALL` | Auto (TrackNetV3 jika checkpoint ada) | Isi `color` untuk memaksa pelacak bola warna lama. |

### 7.3 Dibutuhkan Jika Sinkronisasi Master Teknik, Publish ke DB DEV/R2, atau Preview Web
| Variable | Keperluan | Deskripsi |
|---|---|---|
| `MONGODB_URI` | Fetch Master Teknik & Publish DB | Connection string MongoDB. |
| `MONGODB_DB_PROD` | Fetch Master Teknik (**Read-Only**) | Nama DB produksi (default: `PROD`) untuk ekspor `coaching_skills`. |
| `MONGODB_DB_DEV` | Publish hasil PoC | Nama DB dev (default: `DEV`) — skrip memblokir tulis ke `PROD`. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `NEXT_PUBLIC_R2_PUBLIC_URL` | Publish media PoC | Upload video Tracking, Peta 2D, dan thumbnail ke Cloudflare R2. |
| `NEXT_PUBLIC_BASECAMP_AI` | Web UI Produksi/DEV | Set `1` untuk mengaktifkan rute `/ai`, `/match/[id]`, dan tab *Rekaman & Analisis*. |
| `NEXT_PUBLIC_ACCOUNT_DEMO` | Web UI Mode Demo | Set `1` untuk mengaktifkan perbandingan `?source=poc` di `/ai-demo/*` dan `/akun-demo`. |

**Contoh minimal `.env.local` untuk menjalankan AI Performance Analysis secara lokal:**
```env
GEMINI_API_KEY=your_google_gemini_api_key_here
NEXT_PUBLIC_ACCOUNT_DEMO=1
```

---

## 8. Cara Menjalankan & Menguji Secara Lokal

### A. Menjalankan Ulang Analisis AI pada Job Studio (`/admin/ai`)
1. Pastikan Python venv & dependensi terpasang (`pip install -r poc-ai/requirements.txt`, termasuk `google-genai>=3.5.0` dan `pydantic`).
2. Tambahkan `GEMINI_API_KEY` di `.env.local`.
3. Jalankan analyzer pada folder job tertentu:
   ```bash
   poc-ai/.venv/bin/python poc-ai/scripts/shot_and_match_analyzer.py --job poc-ai/jobs/<job-id>
   ```
   *(Atau jalankan tanpa `--job` untuk menjalankan ulang PoC default ke `src/data/poc-ai-result.json`.)*
4. Cek log output `Gemini analysis status: {'status': 'success', 'model_used': ..., 'latency_sec': ...}`.

### B. Melihat Hasil di UI Web
```bash
NEXT_PUBLIC_ACCOUNT_DEMO=1 npm run dev
```
Lalu buka:
- `http://localhost:3000/ai-demo?source=poc` — melihat `playstyle_tag` pada 4 pemain (*Temukan dirimu*).
- `http://localhost:3000/ai-demo/match?source=poc` — melihat `coach_note` (Draft Catatan Coach) dan statistik interaktif.

---

## 9. Rekomendasi Implementasi ke Basecamp Video Analytics

1. **Alur *Human-in-the-Loop* (Draft → Review Coach → Rapor Pemain)**
   - Simpan hasil Gemini sebagai **Draft Catatan Coach** (`noteByCoach: false`) di koleksi `ai_matches` / `ai_player_claims`.
   - Berikan tombol bagi Coach Basecamp untuk menyetujui (*Approve*) atau menyunting (`coach_note_override`) sebelum masuk ke rapor resmi pemain (`noteByCoach: true`).
2. **Quality-Aware Prompt Guardrails**
   - Kirimkan juga flag `quality` (`inferredShots`, `ballReliable`, `official_sets`) ke dalam prompt dengan instruksi eksplisit:
     - Jangan mengarang angka di luar JSON input.
     - Jika `inferredShots` tinggi (> 40%) untuk pemain sisi dekat, fokuskan evaluasi pada metrik yang reliabel (positioning, % net, deadzone, mobilitas, dan agregat pukulan) alih-alih mengklaim teknik spesifik yang belum terverifikasi.
     - Jika `official_sets` tidak tersedia, jangan menyebut siapa pemenang resmi pertandingan.
3. **Caching & Efisiensi Biaya**
   - Jalankan generasi AI **hanya sekali** di akhir worker job setelah CV selesai, lalu simpan hasilnya di MongoDB.
   - Sediakan endpoint *regenerate* terbatas (mis. hanya oleh admin/coach setelah skor resmi atau nama pemain diperbarui).
4. **Pengembangan Fase Lanjutan**
   - **VLM Clip Verification**: Kirim klip pendek (2–3 detik) pukulan *overhead* terpilih ke Gemini multimodal untuk membedakan teknik halus (`Bandeja` vs `Víbora` vs `Smash x3/x4`) yang sulit dibedakan oleh heuristik 2D.
   - **Analisis Progres Lintas-Match**: Setelah pemain memiliki ≥ 3 match terklaim di `ai_player_claims`, gabungkan histori metrik untuk menghasilkan ringkasan progres bulanan di halaman `/akun`.
