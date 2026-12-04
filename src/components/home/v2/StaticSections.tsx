import Link from "next/link";
import { WHATSAPP_URL } from "@/lib/config";
import { ALL_PINS, PIN_COLORS } from "@/lib/kelasRules";

function Ico({ children }: { children: React.ReactNode }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const CAPABILITIES = [
  { title: "Player tracking", body: "Tiap pemain diikuti sepanjang match", icon: <><rect x="3" y="5" width="7" height="14" rx="1" /><rect x="14" y="5" width="7" height="14" rx="1" /></> },
  { title: "Hitung pukulan", body: "Smash, volley, bandeja, lob, back wall", icon: <><circle cx="12" cy="12" r="8" /><path d="M4 12h16" /></> },
  { title: "Rating AI", body: "Nilai 0–10 per match, kelihatan progresnya", icon: <path d="M12 3 4 7v6c0 4 3.5 7 8 8 4.5-1 8-4 8-8V7Z" /> },
  { title: "Heatmap", body: "Area main favorit & jarak lari", icon: <><rect x="5" y="3" width="14" height="18" rx="2" /><circle cx="10" cy="15" r="3" /><circle cx="14" cy="9" r="2" /></> },
  { title: "Highlight otomatis", body: "Klip vertikal siap buat IG & TikTok", icon: <path d="M7 4v16l13-8Z" /> },
  { title: "AI Coach + coach asli", body: "Draft dari AI, divalidasi coach Basecamp", icon: <path d="M4 5h16v11H8l-4 4Z" /> },
];

export function Capabilities() {
  return (
    <section aria-label="Kemampuan Basecamp AI" className="bg-ink text-snow">
      <div className="max-w-[1280px] mx-auto px-6 md:px-10 py-10 grid grid-cols-2 md:grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
        {CAPABILITIES.map((c) => (
          <div key={c.title} className="p-[18px] rounded-2xl bg-ink-2 flex flex-col gap-2">
            <span className="text-volt">
              <Ico>{c.icon}</Ico>
            </span>
            <b className="text-input">{c.title}</b>
            <span className="text-caption text-snow/70 leading-[1.45]">{c.body}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

const PILLARS = [
  {
    step: "01 · MULAI",
    title: "Mabar with Coach",
    body: "Main rutin tiap minggu, match diatur coach biar seimbang, dan kamu dapet masukan langsung di lapangan.",
    ai: "tiap match direkam, kamu dapet klip dan draft rapor yang dicek coach.",
    href: "/jadwal",
    link: "Lihat jadwal mabar →",
    card: "bg-indigo text-snow",
    iconBox: "bg-volt text-ink",
    aiBox: "bg-snow/8",
    accent: "text-volt",
    muted: "text-snow/80",
    stepColor: "text-snow/65",
    icon: <><circle cx="8" cy="8" r="3" /><circle cx="16" cy="8" r="3" /><path d="M2 20a6 6 0 0 1 12 0M10 20a6 6 0 0 1 12 0" /></>,
  },
  {
    step: "02 · BETAH",
    title: "Battle",
    body: "Adu pasangan, kompetisi, sampai liga. Kumpulin poin dan naik di leaderboard komunitas.",
    ai: "statistik tiap match, rating AI, dan highlight otomatis buat dipamerin.",
    href: "/liga",
    link: "Lihat liga & battle →",
    card: "bg-coral text-ink",
    iconBox: "bg-ink text-volt",
    aiBox: "bg-ink/12",
    accent: "text-ink",
    muted: "text-ink",
    stepColor: "text-ink",
    icon: <><path d="m14 4 6 6-9 9-4 1 1-4Z" /><path d="m4 14 6 6" /></>,
  },
  {
    step: "03 · NAIK LEVEL",
    title: "Coaching",
    tag: "supported by AI",
    body: "Kelas per level dan private coaching. Coach-mu pakai data asli dari match-mu, bukan cuma feeling.",
    ai: "heatmap, gaya pukulan, dan progres Journey Pin jadi bahan latihan.",
    href: "/kelas",
    link: "Lihat kelas →",
    card: "bg-ink text-snow",
    iconBox: "bg-snow text-ink",
    aiBox: "bg-ink-2",
    accent: "text-volt",
    muted: "text-snow/80",
    stepColor: "text-snow/65",
    icon: <><path d="M4 19 10 13l4 4 6-8" /><path d="M15 9h5v5" /></>,
  },
];

export function AboutBasecamp() {
  return (
    <section aria-label="Apa itu Basecamp" className="flex flex-col gap-7">
      <div className="flex flex-wrap gap-x-12 gap-y-6 items-end">
        <div className="flex-[1_1_480px]">
          <div className="text-xs font-bold tracking-[0.14em] text-[#C2381E]">APA ITU BASECAMP</div>
          <h2 className="m-0 mt-3 font-display font-bold text-[36px] md:text-[52px] leading-[1.02] tracking-[-0.025em]">
            Tempat komunitas
            <br />
            di mana <span className="bg-volt px-2.5 rounded-[10px] box-decoration-clone">semua bertumbuh.</span>
          </h2>
        </div>
        <p className="flex-[1_1_360px] m-0 text-[17px] leading-[1.6] text-ink/80">
          Basecamp dimulai dari orang-orang yang cuma mau main bareng tiap minggu. Sekarang jadi rumah buat semua level: dari
          yang baru pegang raket sampai yang siap battle. Coach kami nemenin, dan AI bantu bikin progresmu kelihatan.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-4">
        {PILLARS.map((p) => (
          <article key={p.title} className={`rounded-3xl p-[26px] flex flex-col gap-3.5 ${p.card}`}>
            <div className="flex items-center justify-between">
              <span className={`w-12 h-12 rounded-[14px] flex items-center justify-center ${p.iconBox}`}>
                <Ico>{p.icon}</Ico>
              </span>
              <span className={`text-xs font-bold tracking-[0.1em] ${p.stepColor}`}>{p.step}</span>
            </div>
            <h3 className="m-0 font-display font-bold text-[26px]">
              {p.title}
              {p.tag && <span className="ml-2 text-[15px] font-semibold text-volt align-middle">{p.tag}</span>}
            </h3>
            <p className={`m-0 leading-prose ${p.muted}`}>{p.body}</p>
            <div className={`mt-auto p-3.5 rounded-[14px] text-sm leading-[1.5] ${p.aiBox}`}>
              <b className={p.accent}>+ AI:</b> {p.ai}
            </div>
            <Link href={p.href} className={`font-semibold no-underline hover:underline ${p.accent}`}>
              {p.link}
            </Link>
          </article>
        ))}
      </div>

      <div className="rounded-[20px] bg-white border border-ink/8 px-6 py-5 flex flex-wrap items-center gap-x-7 gap-y-4">
        <span className="font-display font-bold text-lg">Journey Pin</span>
        <span className="flex-[1_1_260px] text-sm text-ink/65">
          Tiap mabar, battle, dan kelas ngisi perjalananmu. Progres diukur dari data, bukan cuma jumlah datang.
        </span>
        <ol className="list-none m-0 p-0 flex flex-wrap items-center gap-2 text-caption font-bold">
          {ALL_PINS.map((pin, i) => (
            <li key={pin} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden="true">→</span>}
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F1ECE3]">
                <span className="w-3 h-3 rounded-full" style={{ background: PIN_COLORS[pin].bg, border: PIN_COLORS[pin].border }} />
                {pin}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const STEPS = [
  { title: "Main seperti biasa", body: "Kamera Basecamp Live merekam tanpa perlu setting apa-apa." },
  { title: "Temukan dirimu", body: "Buka sesinya di Jadwal, tap posisimu di lapangan." },
  { title: "Lihat statistik & klipmu", body: "Rating, heatmap, klip terbaik, plus catatan dari coach." },
];

export function HowItWorks() {
  return (
    <section id="cara-kerja" aria-label="Cara kerja Basecamp AI" className="scroll-mt-28 flex flex-wrap gap-10 items-center">
      <div className="flex-[1_1_400px] min-w-0">
        <div className="text-xs font-bold tracking-[0.14em] text-[#C2381E]">CARA KERJANYA</div>
        <h2 className="m-0 mt-3 font-display font-bold text-[36px] md:text-[48px] leading-[1.05] tracking-[-0.02em]">
          Tap angkanya,
          <br />
          <span className="text-ink/50">tonton momennya.</span>
        </h2>
        <p className="m-0 mt-[18px] text-[17px] leading-[1.6] text-ink/80">
          Setiap sesi di court partner direkam otomatis. AI kami menghitung smash, volley, lob, sampai keluar dari back wall,
          dan tiap angka bisa langsung diputar videonya.
        </p>
        <ol className="list-none m-0 mt-7 p-0 flex flex-col gap-3.5">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3.5 items-start">
              <span className="w-8 h-8 flex-none rounded-full bg-ink text-snow font-bold flex items-center justify-center">{i + 1}</span>
              <div>
                <b>{s.title}</b>
                <div className="text-sm text-ink/65 mt-0.5">{s.body}</div>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="flex-[1_1_440px] min-w-0 rounded-3xl bg-indigo text-snow p-[22px] flex flex-col gap-3.5" aria-label="Contoh tampilan statistik match">
        <div className="font-semibold">Statistik match</div>
        <div className="flex flex-col gap-2.5 p-4 rounded-2xl bg-snow text-ink">
          {[
            { a: 4, label: "Smash", b: 7 },
            { a: 9, label: "Keluar back wall", b: 5, hl: true },
            { a: 11, label: "Lob", b: 7 },
          ].map((r) => (
            <div key={r.label}>
              <div
                className={`flex items-center justify-between gap-2 ${r.hl ? "p-2 -mx-2 rounded-tile bg-[#FFF4D1] border border-volt" : ""}`}
              >
                <span className="px-2.5 py-1 rounded-full bg-indigo text-snow text-caption font-bold">▶ {r.a}</span>
                <span className={`text-sm ${r.hl ? "font-semibold" : ""}`}>{r.label}</span>
                <span className="px-2.5 py-1 rounded-full bg-coral text-ink text-caption font-bold">▶ {r.b}</span>
              </div>
              <div className="flex gap-1 mt-2">
                <span className="h-[5px] rounded-full bg-indigo" style={{ flex: r.a }} />
                <span className="h-[5px] rounded-full bg-coral" style={{ flex: r.b }} />
              </div>
            </div>
          ))}
        </div>
        <div className="text-xs text-snow/65">Contoh tampilan · data ilustrasi</div>
      </div>
    </section>
  );
}

export function CtaBand() {
  return (
    <section aria-label="Ajakan" className="bg-indigo text-snow">
      <div className="max-w-[1200px] mx-auto px-6 md:px-10 py-16 flex flex-wrap gap-6 items-center justify-between">
        <h2 className="m-0 font-display font-bold text-[30px] md:text-[40px] leading-[1.1] tracking-[-0.02em]">
          Mulai. Betah. Naik level.
          <br />
          <span className="text-snow/70">Siap gabung sesi berikutnya?</span>
        </h2>
        <a
          href={WHATSAPP_URL}
          target="_blank"
          rel="noopener"
          className="h-[54px] px-[26px] rounded-full bg-coral text-ink font-bold flex items-center no-underline transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          Daftar via WhatsApp
        </a>
      </div>
    </section>
  );
}
