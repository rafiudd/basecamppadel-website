/**
 * Basecamp Padel Series 2027 — semua isi halaman basecamppadel.id/bps ada di file ini.
 *
 * Cara edit: ganti teks di antara tanda kutip, simpan, lalu deploy. Tidak perlu menyentuh file lain.
 * - Teks dalam [kurung siku] = belum diisi panitia. Cari "[" di file ini sebelum launch.
 * - Tanggal pakai format "YYYY-MM-DD" (WIB).
 * - Status edisi: "open" (bisa daftar), "soon" (segera dibuka), "closed" (ditutup). "Kuota penuh"
 *   muncul otomatis begitu pendaftar mencapai kuota.
 */

export type BpsEditionKey = "e1" | "e2" | "e3" | "bronze";
export type BpsCategoryKey = "men" | "women";
export type BpsEditionStatus = "open" | "soon" | "closed";

export type BpsEdition = {
  key: BpsEditionKey;
  /** Nama pendek di form & kuota, mis. "Edisi 1". */
  label: string;
  /** Hari pertandingan (YYYY-MM-DD), `null` kalau tanggal belum pasti. */
  date: string | null;
  dateLabel: string;
  levelLabel: string;
  /** Level yang bisa dipilih pemain di form untuk edisi ini. */
  levels: string[];
  /** Pasangan per kategori. */
  quota: number;
  status: BpsEditionStatus;
  /** Hari terakhir pendaftaran (YYYY-MM-DD, sampai 23.59 WIB). `null` = sampai kuota penuh. */
  closesOn: string | null;
  /** Ikut dihitung untuk poin Juara Series? */
  series: boolean;
};

export const BPS = {
  path: "/bps",
  name: "Basecamp Padel Series 2027",
  shortName: "Basecamp Padel Series",
  metaTitle: "Basecamp Padel Series 2027 · Turnamen Padel Beginner Purwokerto",
  metaDescription:
    "Turnamen padel berseri 3 edisi untuk Beginner – Upper Beginner di Pine Sports Purwokerto, Jan–Mar 2027. Rp200rb/orang termasuk jersey, total hadiah Rp37 jt + trofi, live di YouTube.",

  organizer: "Basecamp Padel",
  organizerTagline: "Komunitas, coaching & event padel di Purwokerto",
  presentedBy: {
    name: "Pine Sports",
    /** Taruh file logo di public/images/bps/ lalu isi path-nya, mis. "/images/bps/pine.png". `null` = tampil sebagai teks. */
    logo: null as string | null,
  },

  contact: {
    whatsapp: "6285741892603",
    whatsappDisplay: "0857-4189-2603",
    instagram: "basecamppadel.id",
    email: "[email panitia]",
    youtube: "https://youtube.com/@basecamppadel",
    youtubeLive: "https://youtube.com/@basecamppadel/live",
    /** ID video YouTube untuk di-embed di section Livestream (bagian setelah "v=" di link). `null` = kartu link ke channel. */
    youtubeVideoId: null as string | null,
  },

  hero: {
    badges: ["Series pertama di Purwokerto", "Khusus Beginner – Upper Beginner"],
    subtitle: "3 edisi · Jan–Mar 2027 · Pine Sports Purwokerto. Kumpulkan poin, jadi juara series.",
    image: "/images/hero.jpg",
    imageAlt: "Pemain Basecamp Padel melompat untuk smash di court",
    /** Countdown menuju Edisi 1. Jam pakai WIB. */
    countdownTo: "2027-01-31T07:00:00+07:00",
  },

  editions: [
    {
      key: "e1",
      label: "Edisi 1",
      date: "2027-01-31",
      dateLabel: "Minggu, 31 Jan 2027",
      levelLabel: "Beginner – Upper Beginner",
      levels: ["Beginner", "Upper Beginner"],
      quota: 32,
      status: "open",
      closesOn: "2027-01-24", // [cek: H-7]
      series: true,
    },
    {
      key: "e2",
      label: "Edisi 2",
      date: null, // Rencana 28 Feb 2027 jatuh di bulan Ramadan, tanggal menyusul.
      dateLabel: "Tanggal menyusul · Feb–Mar 2027",
      levelLabel: "Beginner – Upper Beginner",
      levels: ["Beginner", "Upper Beginner"],
      quota: 32,
      status: "soon",
      closesOn: null,
      series: true,
    },
    {
      key: "e3",
      label: "Edisi 3 · Grand Final",
      date: "2027-03-28",
      dateLabel: "Minggu, 28 Mar 2027",
      levelLabel: "Beginner – Upper Beginner",
      levels: ["Beginner", "Upper Beginner"],
      quota: 32,
      status: "soon", // dibuka setelah Edisi 1
      closesOn: "2027-03-21", // [cek: H-7]
      series: true,
    },
    {
      key: "bronze",
      label: "Hari Bronze",
      date: "2027-03-27",
      dateLabel: "Sabtu, 27 Mar 2027",
      levelLabel: "Bronze – Low Bronze",
      levels: ["Low Bronze", "Bronze"],
      quota: 16,
      status: "soon", // dibuka setelah Edisi 1
      closesOn: "2027-03-20", // [cek: H-7]
      series: false,
    },
  ] satisfies BpsEdition[] as BpsEdition[],

  /** Kartu jadwal. Edisi 3 menampung 2 hari (Sabtu Bronze, Minggu Grand Final). */
  schedule: [
    { title: "Edisi 1", editions: ["e1"] },
    { title: "Edisi 2", editions: ["e2"] },
    { title: "Edisi 3 · Grand Final", subtitle: "Sabtu–Minggu, 27–28 Mar 2027", editions: ["bronze", "e3"] },
  ] as { title: string; subtitle?: string; editions: BpsEditionKey[] }[],

  /** Keterangan per hari di kartu jadwal. */
  editionNotes: {
    bronze: "Kategori Bronze – Low Bronze, Men's & Women's. Turnamen sekali main, tanpa poin series.",
    e3: "Edisi 3 series + penyerahan trofi Juara Series.",
  } as Partial<Record<BpsEditionKey, string>>,

  categories: [
    { key: "men", label: "Men's Doubles", short: "Men's" },
    { key: "women", label: "Women's Doubles", short: "Women's" },
  ] as { key: BpsCategoryKey; label: string; short: string }[],

  /** Poin series per edisi. Poin dari Edisi 1–3 dijumlah; tertinggi per kategori jadi Juara Series. */
  points: [
    { round: "Juara 1", points: 100 },
    { round: "Juara 2", points: 75 },
    { round: "Juara 3", points: 60 },
    { round: "Peringkat 4", points: 50 },
    { round: "Perempat final", points: 35 },
    { round: "16 besar", points: 20 },
    { round: "Ikut fase grup", points: 10 },
  ],

  prizes: {
    perEdition: [
      { place: "Juara 1", amount: 2_000_000 },
      { place: "Juara 2", amount: 1_500_000 },
      { place: "Juara 3", amount: 1_000_000 },
    ],
    perEditionExtras: "+ voucher Pine + medali",
    series: { amount: 3_000_000, extras: "Trofi Juara Series" },
    bronze: [
      { place: "Juara 1", amount: 1_000_000 },
      { place: "Juara 2", amount: 600_000 },
      { place: "Juara 3", amount: 400_000 },
    ],
    bronzeExtras: "+ medali",
  },

  fee: {
    perPerson: 200_000,
    /** Member Basecamp = sudah main minimal 3x di Basecamp Padel. Diklaim di form, dicek panitia saat verifikasi. */
    memberPerPerson: 175_000,
    memberRule: "Member = sudah main minimal 3x di Basecamp Padel",
    note: "Per orang, per edisi. Berlaku juga untuk Hari Bronze.",
  },

  bank: {
    name: "BCA",
    number: "0463284447",
    holder: "PT JADI KAYA RAYA BERSAMA",
  },

  jersey: {
    note: "Jersey baru tiap edisi (S1, S2, S3), nama kamu dicetak di belakang.",
    models: [
      { key: "sleeveless", label: "Tanpa lengan" },
      { key: "short", label: "Lengan pendek" },
      { key: "long", label: "Lengan panjang" },
      { key: "zip-polo", label: "Polo resleting tanpa lengan", womenOnly: true },
    ] as { key: string; label: string; womenOnly?: boolean }[],
    sizes: ["S", "M", "L", "XL", "2XL", "3XL"],
    nameMaxLength: 12,
    sizeChart: { src: "/images/jersey/6.jpg", alt: "Size chart jersey: S sampai 3XL, lebar dada dan panjang badan" },
  },

  registration: {
    deadlineNote: "Pendaftaran ditutup H-7 tiap edisi atau saat kuota penuh.",
    agreement: "Saya setuju dengan peraturan turnamen & level yang saya isi sesuai kemampuan saya.",
  },

  venue: {
    name: "Pine Sports Purwokerto",
    /** Kosongkan ("") kalau belum ada: halaman cukup menampilkan nama venue + link Maps. */
    address: "",
    mapsQuery: "Pine Sports Purwokerto",
  },

  /** Section "Open Sponsor". Begitu ada sponsor yang deal, tambahkan logonya ke `logos` paket tersebut
   *  (file di public/images/bps/sponsors/): slot otomatis berkurang dan logonya tampil. */
  sponsor: {
    title: "Open sponsor",
    pitch: "Tampil di {jerseys} jersey, livestream & venue",
    body: "Brand kamu dilihat pemain, penonton di venue, dan semua yang nonton live di YouTube Basecamp Padel, sepanjang 3 edisi Jan–Mar 2027.",
    exposure: [
      "Logo di jersey semua pemain",
      "Logo di overlay livestream YouTube",
      "Banner & backdrop di venue",
      "Booth di sponsor village",
      "Mention MC & konten Instagram @basecamppadel.id",
    ],
    tiers: [
      { key: "platinum", label: "Platinum", slots: 1, logos: [] },
      { key: "gold", label: "Gold", slots: 2, logos: [] },
      { key: "silver", label: "Silver", slots: 2, logos: [] },
      { key: "supporting", label: "Supporting", slots: 3, logos: [] },
      { key: "partner", label: "Official Partner", slots: 3, logos: [] },
    ] as { key: string; label: string; slots: number; logos: { name: string; src: string }[] }[],
    proposalNote: "Detail benefit & harga tiap paket ada di proposal.",
    boothFee: 300_000,
    boothNote: "Jualan F&B atau produk di area tenant, per edisi.",
  },

  /** Satu accordion "Info penting": peraturan + FAQ. Urutkan dari yang paling sering ditanya. */
  faq: [
    { q: "Saya baru main beberapa bulan, boleh ikut?", a: "Boleh banget. Series ini memang untuk Beginner – Upper Beginner. Pemain yang pernah juara turnamen level Bronze ke atas tidak boleh ikut series, dan panitia berhak memindahkan pemain yang jelas di atas level." },
    { q: "Harus ikut 3 edisi?", a: "Tidak. Tiap edisi punya juara dan hadiah sendiri. Tapi untuk Juara Series, poin dari 3 edisi dijumlah, jadi makin sering ikut makin besar peluangnya." },
    { q: "Formatnya seperti apa?", a: "32 pasangan per kategori: 8 grup × 4 pasangan, lalu babak gugur. Hari Bronze 16 pasangan (4 grup × 4). 3 court, semua match live di YouTube Basecamp Padel. Detail format match diumumkan sebelum Edisi 1." },
    { q: "Jersey diambil kapan?", a: "Saat registrasi ulang di hari-H, di meja registrasi setelah pintu masuk venue. Jersey wajib dipakai saat bertanding." },
    { q: "Boleh ganti partner di edisi berikutnya?", a: "Boleh. Tapi kalau kalian sudah juara di satu edisi, di edisi berikutnya wajib ganti pasangan." },
    { q: "Telat datang atau tidak hadir?", a: "Toleransi 10 menit dari jadwal match. Lewat dari itu, pasangan dianggap kalah WO." },
    { q: "Pembatalan & refund?", a: "Biaya bisa di-refund kalau pendaftaran ditolak panitia karena tidak sesuai kualifikasi level." },
    { q: "Kapan bayarnya?", a: "Setelah daftar, panitia cek data kalian dan mengabari lewat WhatsApp. Setelah disetujui, baru transfer ke rekening BCA panitia. Belum perlu bayar saat mengisi form." },
    { q: "Ada harga member?", a: "Ada. Member Basecamp (sudah main minimal 3x di Basecamp Padel) cukup bayar Rp175rb per orang, jadi Rp350rb per pasangan per edisi. Hemat Rp25rb per orang. Centang \"Member Basecamp\" di form; panitia cek saat verifikasi." },
    { q: "Nonton gratis?", a: "Gratis! Ajak keluarga & teman buat dukung langsung di venue, atau nonton live di YouTube Basecamp Padel." },
    { q: "Dress code & bola?", a: "Pakai sepatu padel/tenis. Bola disediakan panitia." },
  ],
};

export type BpsContent = typeof BPS;
