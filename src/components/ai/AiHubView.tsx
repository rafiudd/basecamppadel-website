"use client";

import Link from "next/link";
import { useState } from "react";
import { addDays } from "@/lib/classSchedule";
import { formatDayMonth, parseDateParts } from "@/lib/format";
import { ratingChipClass, type AiHub, type AiHubSession, type AiMyMatch } from "@/lib/basecampAi";

const TABS = [
  ["rec", "Rekaman terbaru"],
  ["mine", "Match saya"],
  ["high", "Highlight"],
  ["how", "Cara kerja"],
] as const;
type Tab = (typeof TABS)[number][0];

const KINDS = [
  ["all", "Semua"],
  ["mabar", "Mabar"],
  ["kompetisi", "Kompetisi"],
  ["liga", "Liga"],
  ["kelas", "Kelas"],
] as const;
type KindFilter = (typeof KINDS)[number][0];

const KIND_PILL: Record<AiHubSession["kind"], { label: string; className: string }> = {
  mabar: { label: "Mabar", className: "bg-volt text-ink" },
  kompetisi: { label: "Kompetisi", className: "bg-coral text-ink" },
  liga: { label: "Liga", className: "bg-coral text-ink" },
  kelas: { label: "Kelas", className: "bg-[#3E8E5A] text-snow" },
};

const pill = "px-2 py-0.5 rounded-full text-3xs md:text-[11px] font-bold";
const chip = (on: boolean) =>
  `h-9 px-3.5 rounded-full text-caption cursor-pointer ${on ? "bg-ink text-snow font-semibold border-0" : "bg-transparent text-ink border border-[#DCD5C9] hover:border-ink/40"}`;

const STEPS = [
  ["Main di court partner", "Kamera Basecamp Live merekam otomatis. Gak perlu setting apa-apa."],
  ["AI menganalisis", "Pemain, bola, dan pukulan dilacak otomatis setelah sesi selesai."],
  ["Temukan dirimu", "Tap posisimu di lapangan, buka klip, rating, dan heatmap-mu."],
  ["Dicek coach", "Coach Basecamp menambahkan catatan sebelum rapor masuk ke profilmu."],
];

function SessionCard({ s }: { s: AiHubSession }) {
  const d = parseDateParts(s.date);
  const body = (
    <>
      <div className="flex items-center gap-3">
        <span className="w-[52px] flex-none py-1.5 rounded-xl bg-indigo text-snow text-center text-3xs md:text-[11px] font-semibold leading-tight">
          {d.day}
          <br />
          <b className="font-display text-xl">{d.date}</b>
          <br />
          {d.month}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex gap-1.5">
            <span className={`${pill} ${KIND_PILL[s.kind].className}`}>{KIND_PILL[s.kind].label}</span>
            <span className={`${pill} ${s.ready ? "bg-[#E3F5D9] text-[#2F6B12]" : "bg-[#E4E2F3] text-[#2C2670]"}`}>
              {s.ready ? "Analisis siap" : "Sedang diproses"}
            </span>
          </div>
          <div className="mt-1.5 font-display font-bold text-lg truncate">{s.title}</div>
        </div>
      </div>
      <div className="text-caption text-ink/65">
        {s.venue} · {s.meta}
      </div>
      {s.scores.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {s.scores.map((g, i) => (
            <span key={i} className="px-2.5 py-1 rounded-lg bg-[#F1ECE3] text-caption font-semibold">
              {g}
            </span>
          ))}
        </div>
      )}
    </>
  );

  return s.ready ? (
    <Link href={s.href} className="rounded-[20px] bg-white border border-[#ECE6DC] p-[18px] flex flex-col gap-3 no-underline text-ink hover:border-ink/30 transition-colors">
      {body}
      <span className="mt-auto h-11 rounded-full bg-ink text-snow font-semibold text-sm flex items-center justify-center">Temukan dirimu</span>
    </Link>
  ) : (
    <div className="rounded-[20px] bg-white border border-[#ECE6DC] p-[18px] flex flex-col gap-3 text-ink">
      {body}
      <button
        type="button"
        disabled
        title="Segera hadir"
        className="mt-auto h-11 rounded-full border border-[#DCD5C9] bg-transparent text-ink font-semibold text-sm disabled:opacity-60 disabled:cursor-not-allowed"
      >
        Kabari aku kalau siap
      </button>
    </div>
  );
}

/**
 * /ai hub from the v3 design: search, folder tabs (recordings, my matches, highlights, how it works).
 * Search and filters run on the loaded sessions; "Kabari aku" and clip pages come later.
 */
export function AiHubView({
  hub,
  myMatches,
  signedIn,
  loginHref,
  exampleProfileHref,
  today,
}: {
  hub: AiHub | null;
  myMatches: AiMyMatch[];
  signedIn: boolean;
  loginHref: string;
  /** "Lihat contoh profil" (the /akun-demo page); hidden when that page is off. */
  exampleProfileHref?: string;
  /** YYYY-MM-DD (WIB), for "Minggu ini". */
  today: string;
}) {
  const [tab, setTab] = useState<Tab>("rec");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const [thisWeek, setThisWeek] = useState(false);

  const q = query.trim().toLowerCase();
  const weekStart = addDays(today, -6);
  const sessions = (hub?.sessions ?? []).filter(
    (s) =>
      (kind === "all" || s.kind === kind) &&
      (!thisWeek || (s.date >= weekStart && s.date <= today)) &&
      (!q || [s.title, s.venue, s.meta, formatDayMonth(s.date)].some((t) => t.toLowerCase().includes(q))),
  );
  const live = hub?.live ?? [];
  const clips = hub?.clips ?? [];

  return (
    <>
      <section className="bg-indigo text-snow px-6 md:px-10 pt-9 md:pt-11">
        <div className="max-w-[1200px] mx-auto">
          <div className="text-xs font-bold tracking-[0.14em] text-volt">BASECAMP AI</div>
          <h1 className="mt-2.5 mb-2 font-display font-bold text-[34px] md:text-5xl leading-[1.1] tracking-[-0.02em]">
            Cari match-mu, <span className="text-[#B9B5D6]">lihat datanya.</span>
          </h1>
          <p className="m-0 max-w-[600px] text-[#D6D3E8] leading-prose">
            Semua sesi yang direkam di court partner ada di sini. Buka sesinya, temukan dirimu, lalu tonton klip dan statistikmu.
          </p>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setTab("rec");
            }}
            className="mt-6 max-w-[640px] flex items-center gap-2.5 h-[54px] pl-[18px] pr-2 rounded-full bg-snow"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5E5A6B" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
            <label htmlFor="ai-search" className="sr-only">
              Cari sesi
            </label>
            <input
              id="ai-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari tanggal, venue, atau nama event"
              className="flex-1 min-w-0 border-0 bg-transparent text-ink text-[15px] outline-none"
            />
            <button type="submit" className="h-10 px-[18px] rounded-full bg-coral text-ink font-bold border-0 cursor-pointer">
              Cari
            </button>
          </form>
          <div role="tablist" aria-label="Isi Basecamp AI" className="flex gap-1.5 mt-7 md:mt-[30px] overflow-x-auto scrollbar-none">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`flex-none px-4 md:px-[18px] py-3 rounded-t-xl border-0 text-sm md:text-[15px] font-semibold whitespace-nowrap cursor-pointer ${
                  tab === id ? "bg-snow text-ink" : "bg-transparent text-[#B9B5D6] hover:text-snow"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div role="tabpanel" className="max-w-[1280px] mx-auto w-full box-border px-6 md:px-10 pt-8 pb-14 flex flex-col gap-7 text-ink">
        {tab === "rec" && (
          <>
            <div role="group" aria-label="Filter sesi" className="flex flex-wrap gap-2.5 items-center">
              {KINDS.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)} className={chip(kind === id)}>
                  {label}
                </button>
              ))}
              <button type="button" aria-pressed={thisWeek} onClick={() => setThisWeek((v) => !v)} className={chip(thisWeek)}>
                Minggu ini
              </button>
            </div>

            {live.length === 0 && sessions.length === 0 ? (
              <div className="p-6 rounded-panel border border-dashed border-ink/20 flex flex-col items-start gap-2">
                <div className="font-display font-bold text-lg">{hub ? "Tidak ada sesi yang cocok" : "Belum ada sesi yang terekam"}</div>
                <p className="m-0 text-sm text-ink/65 leading-prose max-w-[560px]">
                  {hub
                    ? "Coba kata kunci atau filter lain."
                    : "Rekaman muncul di sini setelah ada sesi di court partner Basecamp AI. Cari jadwal main yang terdekat dulu."}
                </p>
                {!hub && (
                  <Link href="/agenda" className="text-sm font-semibold text-ink">
                    Lihat semua jadwal →
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-4">
                {live.map((c) => {
                  const inner = (
                    <>
                      <div className="flex items-center gap-2 text-xs font-bold tracking-[0.1em]">
                        <span className="w-2 h-2 rounded-full bg-coral animate-livepulse" />
                        LIVE SEKARANG
                      </div>
                      <div className="aspect-[16/8] rounded-xl bg-[#1F4A2E] flex items-center justify-center">
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M8 5v14l11-7Z" />
                        </svg>
                      </div>
                      <div className="font-display font-bold text-lg">
                        {c.court} · {c.venue}
                      </div>
                      <div className="text-caption text-[#B9B5D6]">{c.scoreLine} · analisis keluar setelah sesi selesai</div>
                    </>
                  );
                  const cls = "rounded-[20px] bg-ink text-snow p-[18px] flex flex-col gap-3 no-underline";
                  return c.href ? (
                    <a key={c.id} href={c.href} target="_blank" rel="noopener" className={cls}>
                      {inner}
                    </a>
                  ) : (
                    <div key={c.id} className={cls}>
                      {inner}
                    </div>
                  );
                })}
                {sessions.map((s) => (
                  <SessionCard key={s.id} s={s} />
                ))}
              </div>
            )}
          </>
        )}

        {tab === "mine" && (
          <div className="rounded-3xl bg-white border border-[#ECE6DC] p-6 md:p-10 flex flex-wrap gap-8 items-center">
            <div className="flex-[1_1_380px]">
              <h2 className="m-0 font-display font-bold text-2xl md:text-[30px]">Semua match-mu di satu tempat</h2>
              <p className="mt-2.5 mb-0 text-ink/65 leading-[1.6]">
                {signedIn
                  ? myMatches.length
                    ? "Match yang udah kamu klaim dengan “Temukan dirimu”, lengkap dengan rating dan klipnya."
                    : "Belum ada match yang kamu klaim. Buka sesi yang terekam, lalu tap posisimu di lapangan."
                  : "Masuk dan semua match yang udah kamu klaim dengan “Temukan dirimu” bakal muncul di sini, lengkap dengan rating, klip, dan progresmu."}
              </p>
              <div className="flex flex-wrap gap-2.5 mt-[22px]">
                {signedIn ? (
                  <Link href="/akun" className="h-[50px] px-[22px] rounded-full bg-coral text-ink font-bold flex items-center no-underline">
                    Buka profilku
                  </Link>
                ) : (
                  <Link href={loginHref} className="h-[50px] px-[22px] rounded-full bg-coral text-ink font-bold flex items-center no-underline">
                    Masuk
                  </Link>
                )}
                {exampleProfileHref && (
                  <Link href={exampleProfileHref} className="h-[50px] px-[22px] rounded-full border border-[#DCD5C9] text-ink font-semibold flex items-center no-underline">
                    Lihat contoh profil
                  </Link>
                )}
              </div>
            </div>
            {myMatches.length > 0 && (
              <div className="flex-[0_1_320px] min-w-0 flex flex-col gap-2">
                {myMatches.slice(0, 5).map((m) => {
                  const inner = (
                    <>
                      <span className={`w-11 h-8 flex-none rounded-lg flex items-center justify-center font-display font-bold ${ratingChipClass(m.rating)}`}>
                        {m.rating.toFixed(1)}
                      </span>
                      <span className="flex-1 min-w-0 truncate text-sm font-semibold">{m.vs}</span>
                      <span className="text-xs text-ink/65">{formatDayMonth(m.date)}</span>
                    </>
                  );
                  const cls = "flex items-center gap-3 p-3 rounded-[14px] bg-snow text-ink no-underline";
                  return m.href ? (
                    <Link key={m.id} href={m.href} className={`${cls} hover:bg-[#F1ECE3]`}>
                      {inner}
                    </Link>
                  ) : (
                    <div key={m.id} className={cls}>
                      {inner}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "high" &&
          (clips.length === 0 ? (
            <div className="p-6 rounded-panel border border-dashed border-ink/20 text-ink/65">Belum ada highlight. Klip terbaik tiap sesi muncul di sini.</div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3.5">
              {clips.map((c) => {
                const inner = (
                  <>
                    <span className="relative aspect-[9/12] bg-[#1F4A2E] flex items-center justify-center">
                      {c.thumbnailUrl && (
                        // eslint-disable-next-line @next/next/no-img-element -- clip thumbnail from the recording backend
                        <img src={c.thumbnailUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
                      )}
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="relative">
                        <path d="M8 5v14l11-7Z" />
                      </svg>
                    </span>
                    <span className="p-3">
                      <span className="block font-bold">{c.title}</span>
                      <span className="block text-xs text-[#B9B5D6] mt-0.5">{c.meta}</span>
                    </span>
                  </>
                );
                const cls = "rounded-[18px] overflow-hidden bg-ink text-snow flex flex-col no-underline";
                return c.href ? (
                  <Link key={c.id} href={c.href} className={cls}>
                    {inner}
                  </Link>
                ) : (
                  <div key={c.id} className={cls}>
                    {inner}
                  </div>
                );
              })}
            </div>
          ))}

        {tab === "how" && (
          <div className="grid grid-cols-1 md:grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
            {STEPS.map(([title, text], i) => (
              <div key={title} className="rounded-[20px] bg-white border border-[#ECE6DC] p-6">
                <div className="font-display font-bold text-[40px] leading-none text-coral">{i + 1}</div>
                <h3 className="mt-2 mb-1.5 font-display font-bold text-xl">{title}</h3>
                <p className="m-0 text-ink/65 leading-[1.55]">{text}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
