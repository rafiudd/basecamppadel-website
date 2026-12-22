# Data yang belum ada untuk UI baru (Basecamp AI v3)

Catatan berjalan selama slicing UI dari artifact desain v3. Setiap baris adalah data yang **dibutuhkan UI tapi belum ada di database / admin**, jadi UI-nya sementara disembunyikan, di-hardcode, atau di-skip.

Admin = scope tim lain: kolom "Admin" di bawah adalah **kontrak** (field apa yang perlu bisa diisi), bukan sudah dikerjakan.

Status: `belum` · `proses` · `selesai`

---

## 1. Link Google Maps venue

| | |
|---|---|
| **Status** | belum |
| **Kondisi sekarang** | Koleksi `venues` cuma punya `name` dan `active`. Form admin venue (`upsertVenue` di `src/app/admin/actions.ts`) cuma menyimpan dua field itu. Tombol "Buka di Google Maps →" di tab Info event (`src/components/jadwal/InfoTab.tsx`) di-hardcode ke `https://maps.google.com`, jadi yang kebuka beranda Maps, bukan lokasi venue. |
| **Field baru** | `venues.maps_url` (string, opsional): link share Google Maps, mis. `https://maps.app.goo.gl/...`.<br>Opsional: `venues.address` (string) untuk ditampilkan sebagai teks. |
| **Level** | Per **venue**, bukan per court: semua court di satu venue lokasinya sama. |
| **Admin** | Form venue: input "Link Google Maps" (validasi diawali `https://`) dan opsional "Alamat". |
| **Dipakai di** | Tab Info event (tombol Maps), kartu agenda `/agenda` (nama venue bisa jadi link), detail kelas. |
| **Fallback UI** | Kalau `maps_url` kosong, tombol Maps **tidak ditampilkan** (bukan link ke beranda Maps). |

## 2. Harga buka rekaman (Basecamp AI)

| | |
|---|---|
| **Status** | belum |
| **Kondisi sekarang** | Desain menulis `[HARGA]` di tombol "Ini aku · Buka …" dan kartu "Buka semua video sesi". Belum ada sumber harganya. |
| **Field baru** | Harga per pemain (buka rekaman sendiri) dan harga per sesi/grup (buka semua video). Perlu diputuskan: global (config) atau per event. |
| **Dipakai di** | Tab "Rekaman & Analisis" di detail event, halaman `/match/[id]`, hub `/ai`. |

## 3. Data AI (rekaman & analisis)

| | |
|---|---|
| **Status** | belum, menunggu kontrak dengan backend AI |
| **Kondisi sekarang** | Tidak ada data rekaman/analisis di DB. Halaman yang butuh data ini (B2–B5) belum di-slice. |
| **Data yang dibutuhkan** | Per event/sesi: daftar match + skor per match, link video.<br>Per match: posisi pemain (untuk "Temukan dirimu"), statistik tim (poin menang, smash, rally panjang), momen/klip dengan timestamp.<br>Per pemain: rating AI per match, jumlah pukulan, winner, jarak lari, heatmap, gaya pukulan, klip. |
| **Dipakai di** | Detail event tab "Rekaman & Analisis" (B2), `/match/[id]` (B3), `/ai` (B4), profil "Statistik AI" (B5). |
| **Fallback UI** | Di balik flag `NEXT_PUBLIC_BASECAMP_AI`; tanpa data → empty state. |
| **Kontrak (sudah di kode)** | `src/lib/basecampAi.ts`: tipe `AiPlayerStats` (form rating, gaya pukulan, heatmap + insight, klip) dan loader `getAiPlayerStats(playerId)` yang sekarang selalu `null`. Backend tinggal mengisi loader ini; komponen `AiStatsCard` tidak perlu diubah. Contoh isi lengkap: `demoAiStats` di `src/lib/demoAccount.ts`.<br>Detail event: tipe `AiEventSession` (match per sesi, 4 pemain dengan posisi di court, rating, momen, perbandingan tim, harga) dan loader `getAiEventSession(eventId)` yang sekarang juga `null`. |
| **Pembayaran** | Desain memakai QRIS ("Bayar pakai QRIS"). Belum ada backend pembayaran, jadi tombol buka rekaman sementara diarahkan ke WhatsApp. |

## 4. Akun sosial media

| | |
|---|---|
| **Status** | belum |
| **Kondisi sekarang** | Footer desain punya ikon TikTok, tapi belum ada URL-nya, jadi ikonnya di-skip. Link Instagram masih ditulis langsung di `src/components/Footer.tsx`. |
| **Field baru** | Env `NEXT_PUBLIC_TIKTOK_URL` (dan sebaiknya `NEXT_PUBLIC_INSTAGRAM_URL`) di `src/lib/config.ts`, sama seperti `YOUTUBE_URL`. |
| **Fallback UI** | Ikon tidak tampil kalau URL kosong. |

## 5. Tanggal volume liga

| | |
|---|---|
| **Status** | belum (nice to have) |
| **Kondisi sekarang** | Volume liga yang belum punya event cuma punya `approx_date` berupa teks bebas, jadi timeline liga di `/agenda` menampilkan teks apa adanya dan tidak bisa diurutkan/difilter per tanggal. |
| **Field baru** | Tanggal perkiraan dalam format tanggal (mis. `approx_date_value`), teks bebas tetap boleh sebagai label. |

## 6. Fitur yang di-skip karena belum ada backend

| Fitur di desain | Halaman | Yang dibutuhkan |
|---|---|---|
| "Langganan kalender" | `/agenda` | Feed iCal (`.ics`) dari event + jadwal kelas. |
| Daftar tunggu (waiting list) saat penuh | `/agenda`, kelas | Koleksi waiting list + notifikasi saat ada slot. |
| Tab "Peserta · N" | Detail event | Data sudah ada (`registeredParticipants` / `registeredTeams`); tinggal keputusan UI, bukan gap data. |
