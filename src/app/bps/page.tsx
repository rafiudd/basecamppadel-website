import type { Metadata } from "next";
import Image from "next/image";
import { BPS } from "@/content/bps2027";
import {
  EDITION_STATE_LABEL,
  editionByKey,
  editionState,
  rupiahShort,
  totalJerseys,
  totalPrizeMoney,
  whatsappUrl,
  type BpsEditionState,
  type BpsQuotaCounts,
} from "@/lib/bps";
import { getQuotaCounts } from "@/lib/server/bps";
import "./bps.css";
import { MountainMark } from "@/components/Logo";
import { Nav } from "@/components/Nav";
import { AccountChipProvider } from "@/components/account/useAccountChip";
import { RegisterDialog } from "@/components/bps/RegisterDialog";
import { CountUp, Countdown, MobileCta, SectionNav } from "@/components/bps/Interactive";

export const revalidate = 30;

export const metadata: Metadata = {
  title: BPS.metaTitle,
  description: BPS.metaDescription,
  alternates: { canonical: BPS.path },
  openGraph: { title: BPS.metaTitle, description: BPS.metaDescription, url: BPS.path, siteName: "Basecamp Padel", locale: "id_ID", type: "website" },
  twitter: { card: "summary_large_image", title: BPS.metaTitle, description: BPS.metaDescription },
};

const NAV = [
  { id: "tentang", label: "Tentang" },
  { id: "jadwal", label: "Jadwal & Hadiah" },
  { id: "sponsor", label: "Sponsor" },
  { id: "info", label: "FAQ" },
];

const STATE_STYLE: Record<BpsEditionState, string> = {
  open: "bg-win text-white",
  soon: "bg-yellow text-indigo",
  closed: "bg-snow/15 text-snow/70",
  full: "bg-[#D9441F] text-white",
};

const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(BPS.venue.mapsQuery)}`;

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#D9441F]">{children}</div>;
}

function H2({ children, light }: { children: React.ReactNode; light?: boolean }) {
  return <h2 className={`mt-2 font-display text-3xl font-bold leading-[1.08] sm:text-4xl ${light ? "text-snow" : "text-indigo"}`}>{children}</h2>;
}

function PineMark({ className = "" }: { className?: string }) {
  return BPS.presentedBy.logo ? (
    <Image src={BPS.presentedBy.logo} alt={BPS.presentedBy.name} width={120} height={40} className={`h-8 w-auto ${className}`} />
  ) : (
    <span className={`font-display font-bold tracking-wide ${className}`}>{BPS.presentedBy.name}</span>
  );
}

/** Court lines + ball, the motif of the BPS Instagram posts. Desktop: full court beside the content; phones: faint lines at the edge only. */
function Ball({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <circle cx="50" cy="50" r="48" fill="#FFD43B" />
      <path d="M8 34c22 10 62 10 84 0M8 66c22-10 62-10 84 0" stroke="#1B1650" strokeWidth="6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function CourtMotif() {
  const court = (
    <svg viewBox="0 0 340 460" className="bps-draw h-full w-full" fill="none">
      <rect x="2" y="2" width="336" height="456" rx="10" stroke="#3A3394" strokeWidth="4" />
      <line x1="2" y1="230" x2="338" y2="230" stroke="#FF5A3C" strokeOpacity="0.6" strokeWidth="5" style={{ "--d": "900ms" } as React.CSSProperties} />
      <line x1="2" y1="80" x2="338" y2="80" stroke="#3A3394" strokeWidth="4" style={{ "--d": "500ms" } as React.CSSProperties} />
      <line x1="2" y1="380" x2="338" y2="380" stroke="#3A3394" strokeWidth="4" style={{ "--d": "500ms" } as React.CSSProperties} />
      <line x1="170" y1="80" x2="170" y2="380" stroke="#3A3394" strokeWidth="4" style={{ "--d": "700ms" } as React.CSSProperties} />
    </svg>
  );
  return (
    <>
      <div className="pointer-events-none absolute -right-44 top-28 h-[420px] w-[300px] opacity-50 lg:hidden" aria-hidden="true">
        {court}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-1/2 hidden w-full max-w-5xl -translate-x-1/2 lg:block" aria-hidden="true">
        <div className="absolute right-5 top-16 h-[500px] w-[370px]">
          {court}
          <div className="bps-rally">
            <div className="bps-hop-shadow absolute left-1 top-12 h-4 w-12 rounded-full bg-black/60 blur-md" />
            <Ball className="bps-hop h-14 w-14 drop-shadow-[0_10px_24px_rgba(0,0,0,0.35)]" />
          </div>
          <div className="bps-float absolute -left-16 bottom-14 rounded-panel bg-coral px-5 py-4 text-white shadow-[0_20px_50px_-20px_rgba(0,0,0,0.6)]">
            <div className="text-3xs font-bold uppercase tracking-caps text-white/85">Juara Series</div>
            <div className="font-display text-2xl font-bold">Trofi + {rupiahShort(BPS.prizes.series.amount)}</div>
          </div>
        </div>
      </div>
    </>
  );
}

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

function Hero() {
  const e1 = editionByKey("e1")!;
  const title: [string, boolean][] = [["Basecamp", false], ["Padel", false], ["Series", true], ["2027", false]];
  return (
    <header className="relative overflow-hidden bg-indigo text-snow">
      <Image src={BPS.hero.image} alt={BPS.hero.imageAlt} fill priority sizes="100vw" className="bps-kenburns object-cover object-[65%_30%] opacity-30" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(27,22,80,0.55)_0%,rgba(27,22,80,0.92)_50%,#1B1650_100%)]" />
      <div className="absolute -left-40 top-1/3 h-[420px] w-[420px] rounded-full bg-coral/20 blur-[120px]" aria-hidden="true" />
      <CourtMotif />
      <div className="relative mx-auto w-full max-w-5xl px-5 pb-10 pt-5 sm:pb-16 sm:pt-12 lg:[&>*]:max-w-[560px]">
        <div className="bps-rise flex items-center justify-end gap-2 text-xs text-snow/70 lg:justify-start">
          presented by <PineMark className="text-base text-snow" />
        </div>
        <div className="bps-rise mt-4 flex flex-wrap gap-1.5" style={delay(100)}>
          <span className="rounded-full bg-coral px-2.5 py-1 text-2xs font-bold uppercase tracking-tag text-white">{BPS.hero.badges[1].replace("Khusus ", "")}</span>
          <span className="rounded-full border-2 border-yellow px-2.5 py-[2px] text-2xs font-bold uppercase tracking-tag text-yellow">Men&apos;s & Women&apos;s</span>
        </div>
        <h1 className="mt-4 font-display text-[46px] font-bold leading-[0.95] sm:text-7xl">
          {title.map(([w, hl], i) => (
            <span key={w}>
              <span className="bps-word">
                <span className={hl ? "bps-shine" : ""} style={delay(180 + i * 110)}>{w}</span>
              </span>{" "}
            </span>
          ))}
        </h1>
        <p className="bps-rise mt-3 font-display text-xl font-bold text-coral sm:text-2xl" style={delay(650)}>
          Edisi 1 · {e1.dateLabel}
        </p>
        <p className="bps-rise mt-1 text-sm text-snow/80 sm:text-base" style={delay(700)}>{BPS.venue.name} · 3 edisi, Jan–Mar 2027</p>

        <dl className="bps-rise mt-6 grid grid-cols-[1.3fr_1fr_1fr] divide-x divide-white/15 rounded-panel border border-white/15 bg-white/[0.06] py-4 [&>div]:px-3 sm:[&>div]:px-4 backdrop-blur-sm" style={delay(800)}>
          <div className="px-4">
            <dt className="text-3xs font-bold uppercase tracking-tag text-snow/60">Total hadiah</dt>
            <dd className="font-display text-3xl font-bold leading-tight text-yellow sm:text-4xl">
              <CountUp value={Math.round(totalPrizeMoney() / 1_000_000)} prefix="Rp" suffix=" jt" />
            </dd>
          </div>
          <div className="px-4">
            <dt className="text-3xs font-bold uppercase tracking-tag text-snow/60">Biaya</dt>
            <dd className="font-display text-xl font-bold leading-tight sm:text-2xl">{rupiahShort(BPS.fee.perPerson)}</dd>
            <dd className="text-2xs text-snow/60">/orang + jersey</dd>
            <dd className="text-2xs font-semibold text-yellow">Member {rupiahShort(BPS.fee.memberPerPerson)}</dd>
          </div>
          <div className="px-4">
            <dt className="text-3xs font-bold uppercase tracking-tag text-snow/60">Kuota</dt>
            <dd className="font-display text-xl font-bold leading-tight sm:text-2xl">{e1.quota}</dd>
            <dd className="text-2xs text-snow/60">pasangan</dd>
          </div>
        </dl>

        <div className="bps-rise mt-5 grid grid-cols-[1.5fr_1fr] gap-2.5" style={delay(900)}>
          <a id="hero-cta" href="#daftar" className="bps-glow rounded-full bg-coral px-5 py-4 text-center font-display text-lg font-bold text-white transition-transform hover:scale-[1.03] active:scale-95">
            Daftar Sekarang
          </a>
          <a href="#jadwal" className="rounded-full border border-white/25 px-4 py-4 text-center font-display text-lg font-bold text-snow transition-colors hover:bg-white/10">
            Jadwal
          </a>
        </div>

        <div className="bps-rise mt-7" style={delay(1000)}>
          <div className="mb-2 text-2xs font-bold uppercase tracking-caps text-snow/55">Menuju Edisi 1</div>
          <Countdown to={BPS.hero.countdownTo} />
        </div>
      </div>
    </header>
  );
}

function About() {
  const points = [
    { t: "3 edisi, Jan–Mar 2027", d: "Ikut satu edisi atau semuanya. Daftar & bayar per edisi." },
    { t: "Poin dijumlah jadi Juara Series", d: "Poin dari 3 edisi dijumlah per kategori. Poin tertinggi jadi Juara Series." },
    { t: "Khusus Beginner – Upper Beginner", d: "Level tiap pasangan dicek panitia supaya match seimbang dan seru." },
    { t: "Jersey nama + live YouTube", d: "Tiap pemain dapat jersey dengan nama sendiri. Match disiarkan langsung." },
  ];
  return (
    <section id="tentang" className="scroll-mt-[100px] md:scroll-mt-[133px] bg-snow px-5 py-14">
      <div className="mx-auto w-full max-w-5xl">
        <Eyebrow>Apa itu Basecamp Padel Series?</Eyebrow>
        <H2>Series padel pertama untuk pemula di Purwokerto</H2>
        <p className="mt-3 max-w-2xl text-indigo/75">
          {BPS.name} adalah turnamen doubles berseri dari {BPS.organizer}, presented by {BPS.presentedBy.name}.
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {points.map((x, i) => (
            <li key={x.t} className="bps-reveal rounded-panel bg-white p-4 transition-transform hover:-translate-y-1">
              <span className="font-display text-sm font-bold text-[#D9441F]">0{i + 1}</span>
              <h3 className="mt-1 font-display text-lg font-bold leading-tight">{x.t}</h3>
              <p className="mt-1 text-sm text-indigo/70">{x.d}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

function Schedule({ counts }: { counts: BpsQuotaCounts }) {
  const p = BPS.prizes;
  // One row per edition card. Only an edition that is open shows its date; the rest say "Segera hadir".
  const note: Record<string, string> = {
    "Edisi 2": "Tanggal diumumkan",
    "Edisi 3 · Grand Final": "+ Hari Bronze",
  };
  const rows = BPS.schedule.map((card, idx) => {
    const eds = card.editions.map((k) => editionByKey(k)!);
    const main = eds.find((e) => e.series) ?? eds[0];
    return { card, idx, main, st: editionState(main, counts) };
  });
  return (
    <section id="jadwal" className="scroll-mt-[100px] md:scroll-mt-[133px] bg-indigo px-5 py-14 text-snow">
      <div className="mx-auto w-full max-w-5xl">
        <div className="text-xs font-bold uppercase tracking-[0.14em] text-yellow">Jadwal & hadiah</div>
        <H2 light>3 edisi, total hadiah {rupiahShort(totalPrizeMoney())}</H2>
        <div className="mt-7 grid gap-5 lg:grid-cols-[1fr_1fr]">
          <div>
            <ol className="relative space-y-2 before:absolute before:bottom-6 before:left-[31px] before:top-6 before:w-0.5 before:bg-white/10">
              {rows.map(({ card, idx, main, st }) => {
                const open = st === "open";
                const d = open && main.date ? new Date(`${main.date}T12:00:00+07:00`) : null;
                return (
                  <li key={card.title} className={`bps-reveal relative flex items-center gap-4 rounded-card p-3 ${open ? "bg-white/[0.1] ring-1 ring-coral/60" : "bg-white/[0.04]"}`}>
                    <div className={`flex h-12 w-12 flex-none flex-col items-center justify-center rounded-tile leading-none ${open ? "bg-coral text-white" : "bg-indigo text-snow/70 ring-1 ring-white/15"}`}>
                      <span className="font-display text-lg font-bold">{d ? d.getUTCDate() : idx + 1}</span>
                      <span className="text-3xs font-bold uppercase">{d ? MONTHS[d.getUTCMonth()] : "Edisi"}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-display font-bold leading-tight">{card.title}</div>
                      <div className="text-sm text-snow/60">{d ? `${WEEKDAYS[d.getUTCDay()]} · ${d.getUTCFullYear()}` : note[card.title]}</div>
                    </div>
                    <span className={`flex-none rounded-full px-2.5 py-0.5 text-3xs font-bold uppercase tracking-tag ${STATE_STYLE[st]}`}>{EDITION_STATE_LABEL[st]}</span>
                  </li>
                );
              })}
            </ol>
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="mt-3 block text-sm text-snow/70 hover:text-yellow">
              {BPS.venue.name} · 3 court · live YouTube <span className="whitespace-nowrap font-bold text-yellow">Maps →</span>
            </a>
          </div>

          <div className="bps-reveal flex flex-col gap-3">
            <div className="relative overflow-hidden rounded-panel bg-coral p-5 text-white">
              <svg viewBox="0 0 64 64" className="absolute -right-3 -top-3 h-28 w-28 opacity-20" fill="currentColor" aria-hidden="true">
                <path d="M16 6h32v6h10v8c0 9-7 15-15 16-2 6-6 9-9 10v8h10v6H20v-6h10v-8c-3-1-7-4-9-10-8-1-15-7-15-16v-8h10V6Zm-4 12v2c0 5 4 9 9 10-1-3-1-7-1-12h-8Zm40 0h-8c0 5 0 9-1 12 5-1 9-5 9-10v-2Z" />
              </svg>
              <div className="text-2xs font-bold uppercase tracking-caps text-white/85">Juara Series · per kategori</div>
              <div className="mt-1 font-display text-4xl font-bold">Trofi + {rupiahShort(p.series.amount)}</div>
              <p className="mt-1 text-sm text-white/85">Total poin Edisi 1–3 tertinggi.</p>
            </div>
            <div className="rounded-panel border border-white/10 bg-white/[0.05] p-5">
              <div className="text-2xs font-bold uppercase tracking-caps text-yellow">Tiap edisi · per kategori</div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {p.perEdition.map((r) => (
                  <div key={r.place}>
                    <div className="text-3xs font-bold uppercase tracking-tag text-snow/55">{r.place}</div>
                    <div className="font-display text-2xl font-bold">{rupiahShort(r.amount)}</div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-sm text-snow/60">
                {p.perEditionExtras}. Hari Bronze: {p.bronze.map((r) => rupiahShort(r.amount)).join(" · ")} {p.bronzeExtras}.
              </p>
            </div>
            <div className="rounded-panel bg-snow p-4 text-indigo">
              <div className="font-display font-bold">Poin series per edisi</div>
              <ul className="mt-2 grid grid-cols-2 gap-x-5 gap-y-1 text-sm">
                {BPS.points.map((r, i) => (
                  <li key={r.round} className={`flex justify-between border-b border-indigo/10 py-1 ${i === 0 ? "font-bold" : ""}`}>
                    <span>{r.round}</span>
                    <span className="font-display font-bold">{r.points}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Sponsor placement on the series jersey, front and back (matches the jersey design from the committee). */
function JerseyMock() {
  const shirt = "M110 10Q150 40 190 10L262 40L300 118L256 140L230 96V300H70V96L44 140L0 118L38 40Z";
  const neck = "M110 10Q150 40 190 10";
  const sleeve = (x: number, y: number, rot: number, label: string, d: number) => (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <rect x="-9" y="-24" width="18" height="48" rx="4" fill="#C9C6E6" className="bps-glint" style={{ animationDelay: `${d}ms` }} />
      <text transform="rotate(90)" textAnchor="middle" y="3" fontSize="7" fontWeight="700" fill="#1B1650">{label}</text>
    </g>
  );
  const box = (x: number, y: number, w: number, h: number, fill: string, label: string, size: number, d: number) => (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={h > 20 ? 9 : 4} fill={fill} className="bps-glint" style={{ animationDelay: `${d}ms` }} />
      <text x={x + w / 2} y={y + h / 2 + size * 0.36} textAnchor="middle" fontSize={size} fontWeight="800" fill={size < 8 ? "#fff" : "#1B1650"} fontFamily="var(--font-display)">
        {label}
      </text>
    </g>
  );
  const base = (
    <>
      <path d={shirt} fill="#1B1650" stroke="#2E2878" strokeWidth="2" />
      <path d={neck} stroke="#FF6B4A" strokeWidth="8" fill="none" strokeLinecap="round" />
      <path d="M3 113L47 133M253 133L297 113" stroke="#FF6B4A" strokeWidth="9" />
    </>
  );
  return (
    <svg viewBox="0 0 640 340" className="h-full w-full drop-shadow-[0_30px_40px_rgba(0,0,0,0.45)]" role="img" aria-label="Penempatan logo sponsor di jersey, depan dan belakang">
      <g transform="translate(10 6)">
        {base}
        <path d="M86 62l9-16 9 16Z" fill="#FF6B4A" />
        <circle cx="95" cy="44" r="4" fill="#FFD43B" />
        <text x="110" y="52" fontSize="8.5" fontWeight="800" fill="#fff" fontFamily="var(--font-display)">BASECAMP</text>
        <text x="110" y="62" fontSize="7.5" fontWeight="800" fill="#FF6B4A" fontFamily="var(--font-display)">PADEL SERIES</text>
        <ellipse cx="201" cy="50" rx="27" ry="17" fill="none" stroke="#fff" strokeWidth="2" transform="rotate(-12 201 50)" />
        <text x="201" y="55" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff" fontFamily="Georgia, serif">PINE</text>
        {box(85, 104, 130, 56, "#E8E6F5", "PLATINUM", 14, 0)}
        {sleeve(37, 84, -20, "SILVER 1", 300)}
        {sleeve(263, 84, 20, "SILVER 2", 450)}
        <text x="150" y="330" textAnchor="middle" fontSize="11" fontWeight="700" fill="rgba(251,247,241,0.5)" letterSpacing="2">DEPAN</text>
      </g>
      <g transform="translate(330 6)">
        {base}
        <rect x="134" y="36" width="32" height="20" fill="#fff" stroke="#ccc" strokeWidth="1" />
        <rect x="134" y="36" width="32" height="10" fill="#E03C31" />
        <text x="150" y="92" textAnchor="middle" fontSize="17" fontWeight="800" fill="#fff" letterSpacing="1" fontFamily="var(--font-display)">NAMA PEMAIN</text>
        {box(95, 110, 110, 34, "#FFD43B", "GOLD 1", 13, 150)}
        {box(95, 156, 110, 34, "#FFD43B", "GOLD 2", 13, 300)}
        {box(95, 262, 34, 14, "#8E8BBE", "SUP 1", 6, 600)}
        {box(133, 262, 34, 14, "#8E8BBE", "SUP 2", 6, 750)}
        {box(171, 262, 34, 14, "#8E8BBE", "SUP 3", 6, 900)}
        {sleeve(37, 84, -20, "SILVER 2", 450)}
        {sleeve(263, 84, 20, "SILVER 1", 300)}
        <text x="150" y="330" textAnchor="middle" fontSize="11" fontWeight="700" fill="rgba(251,247,241,0.5)" letterSpacing="2">BELAKANG</text>
      </g>
    </svg>
  );
}

function Sponsors() {
  const sp = BPS.sponsor;
  return (
    <section id="sponsor" className="relative scroll-mt-[100px] md:scroll-mt-[133px] overflow-hidden px-5 py-16 text-snow" style={{ background: "radial-gradient(ellipse at top right, rgba(255,90,60,0.25), transparent 55%), radial-gradient(ellipse at bottom left, rgba(255,212,59,0.12), transparent 50%), #120E3A" }}>
      <div className="mx-auto grid w-full max-w-5xl items-center gap-8 lg:grid-cols-[1fr_1.15fr]">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.14em] text-yellow">{sp.title}</div>
          <h2 className="mt-2 font-display text-4xl font-bold leading-[1.02] sm:text-5xl">
            Tampil di <span className="bps-shine">{totalJerseys()} jersey</span>, livestream & venue
          </h2>
          <p className="mt-3 max-w-xl text-snow/75">{sp.body}</p>
          <ul className="mt-6 grid gap-2 sm:grid-cols-2">
            {sp.exposure.map((x, i) => (
              <li key={x} className="bps-reveal flex items-center gap-3 rounded-card border border-white/10 bg-white/[0.05] px-3 py-2.5 text-sm">
                <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-coral font-display text-xs font-bold">{i + 1}</span>
                {x}
              </li>
            ))}
          </ul>
        </div>
        <figure className="mx-auto w-full max-w-[560px]">
          <div className="bps-bob aspect-[640/340]">
            <JerseyMock />
          </div>
          <figcaption className="mt-2 text-center text-caption text-snow/45">Penempatan logo sponsor di jersey series</figcaption>
        </figure>
      </div>

      <div className="mx-auto mt-10 w-full max-w-5xl">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
          <h3 className="font-display text-xl font-bold">Paket sponsor</h3>
          <span className="text-caption text-snow/55">{sp.proposalNote}</span>
        </div>
        <ul className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5">
          {sp.tiers.map((t, i) => {
            const left = Math.max(0, t.slots - t.logos.length);
            const top = i === 0;
            return (
              <li
                key={t.key}
                className={`bps-reveal rounded-panel p-4 transition-transform hover:-translate-y-1 ${top ? "col-span-2 bg-yellow text-indigo shadow-[0_20px_40px_-20px_rgba(255,212,59,0.7)] md:col-span-1" : "border border-white/15 bg-white/[0.05]"}`}
              >
                <div className={`text-3xs font-bold uppercase tracking-caps ${top ? "text-indigo/60" : "text-snow/50"}`}>Tier {i + 1}</div>
                <div className="font-display text-lg font-bold leading-tight">{t.label}</div>
                <div className="mt-3 flex gap-1.5" aria-label={`${left} dari ${t.slots} slot tersedia`}>
                  {Array.from({ length: t.slots }, (_, n) => (
                    <span key={n} className={`h-2.5 w-2.5 rounded-full ${n < t.logos.length ? (top ? "bg-indigo/30" : "bg-white/25") : top ? "bg-indigo" : "bg-yellow"}`} />
                  ))}
                </div>
                <div className={`mt-1 text-xs font-semibold ${top ? "text-indigo/70" : "text-snow/60"}`}>{left ? `${left} slot tersisa` : "Penuh"}</div>
                {t.logos.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {t.logos.map((l) => (
                      <span key={l.name} className="flex h-9 items-center rounded-tile bg-white px-2">
                        <Image src={l.src} alt={l.name} width={100} height={32} className="h-6 w-auto object-contain" />
                      </span>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <div className="mt-6 grid gap-2.5 sm:grid-cols-[1.4fr_1fr]">
          <a
            href={whatsappUrl(`Halo Basecamp Padel, saya tertarik jadi sponsor ${BPS.name}. Boleh minta proposalnya?`)}
            target="_blank"
            rel="noopener noreferrer"
            className="bps-glow rounded-full bg-coral px-6 py-4 text-center font-display text-lg font-bold text-white transition-transform hover:scale-[1.02]"
          >
            Minta proposal sponsor →
          </a>
          <a
            href={whatsappUrl(`Halo Basecamp Padel, saya mau buka booth tenant di ${BPS.name}.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-white/25 px-6 py-3 text-center transition-colors hover:bg-white/10"
          >
            <span className="block font-semibold">Buka booth tenant · {rupiahShort(sp.boothFee)}/edisi</span>
            <span className="block text-caption text-snow/55">{sp.boothNote}</span>
          </a>
        </div>
      </div>
    </section>
  );
}

function Info() {
  return (
    <section id="info" className="scroll-mt-[100px] md:scroll-mt-[133px] bg-snow px-5 py-14">
      <div className="mx-auto w-full max-w-2xl">
        <Eyebrow>Info penting</Eyebrow>
        <H2>Peraturan & FAQ</H2>
        <div className="mt-6 space-y-2">
          {BPS.faq.map((f) => (
            <details key={f.q} className="group rounded-card bg-white px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
                {f.q}
                <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-coral/10 text-lg text-[#D9441F] transition group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-indigo/80">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const c = BPS.contact;
  return (
    <footer className="bg-indigo px-5 pb-32 pt-10 text-snow md:pb-10">
      <div className="mx-auto w-full max-w-5xl">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <MountainMark size={36} />
            <div>
              <div className="font-display font-bold leading-none">Basecamp <span className="text-coral">Padel</span></div>
              <div className="mt-1 text-xs text-snow/55">presented by {BPS.presentedBy.name}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <a href={`https://wa.me/${c.whatsapp}`} target="_blank" rel="noopener noreferrer" className="font-semibold">WA {c.whatsappDisplay}</a>
            <a href={`https://instagram.com/${c.instagram}`} target="_blank" rel="noopener noreferrer" className="font-semibold">@{c.instagram}</a>
            <a href={c.youtubeLive} target="_blank" rel="noopener noreferrer" className="font-semibold">YouTube Live</a>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default async function BpsPage() {
  let counts: BpsQuotaCounts = {};
  try {
    counts = await getQuotaCounts();
  } catch {
    // Page still renders (quota shows 0) if the database is briefly unreachable; the action re-checks.
  }
  return (
    <div className="bg-snow font-sans text-indigo">
      {/* Same top nav as the rest of the site; this page's own sections become a tab strip under it. */}
      <AccountChipProvider>
        <Nav />
      </AccountChipProvider>
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 border-b border-white/10 bg-indigo/95 text-snow backdrop-blur md:top-[88px]">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-2 md:px-4">
          <div className="min-w-0 flex-1">
            <SectionNav links={NAV} />
          </div>
          <a href="#daftar" className="hidden flex-none rounded-full bg-coral px-4 py-1.5 text-sm font-bold text-white md:block">Daftar sekarang</a>
        </div>
      </div>
      <Hero />
      <About />
      <Schedule counts={counts} />
      <Sponsors />
      <Info />
      <Footer />
      <RegisterDialog counts={counts} />
      <MobileCta registerHref="#daftar" whatsappHref={whatsappUrl(`Halo panitia ${BPS.shortName}, saya mau tanya soal pendaftaran.`)} />
    </div>
  );
}
