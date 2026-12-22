import Link from "next/link";
import { BASECAMP_AI_LIVE } from "@/lib/config";

/** A tap-to-watch stat row: Team A count · label · Team B count. */
function StatRow({ a, label, b, highlight = false }: { a: number; label: string; b: number; highlight?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between gap-2 ${highlight ? "p-2 -mx-2 rounded-tile bg-[#FFF4D1] border border-volt" : ""}`}
    >
      <span className="px-2.5 py-1 rounded-full bg-indigo text-snow text-caption font-bold">▶ {a}</span>
      <span className={`text-caption ${highlight ? "font-semibold" : "font-medium"}`}>{label}</span>
      <span className="px-2.5 py-1 rounded-full bg-coral text-ink text-caption font-bold">▶ {b}</span>
    </div>
  );
}

/** Court-camera still with AI tracking boxes — an illustration of the product, not live data. */
function TrackingIllustration() {
  return (
    <div className="relative" aria-hidden="true">
      <div className="relative aspect-[16/10] rounded-[22px] overflow-hidden bg-[#1F4A2E] border border-snow/15">
        <div className="absolute left-[16%] right-[16%] top-[12%] bottom-[6%] border-2 border-snow/50 [transform:perspective(500px)_rotateX(38deg)] origin-bottom" />
        <div className="absolute left-[10%] right-[10%] top-[46%] h-[3px] bg-snow/70" />
        <div className="absolute left-[20%] top-[55%] w-[11%] h-[33%] border-2 border-volt rounded-md">
          <span className="absolute -top-6 -left-0.5 px-2 py-0.5 rounded bg-volt text-ink text-2xs font-bold whitespace-nowrap">Kamu</span>
        </div>
        <div className="absolute left-[63%] top-[57%] w-[11%] h-[31%] border-2 border-coral rounded-md">
          <span className="absolute -top-6 -left-0.5 px-2 py-0.5 rounded bg-coral text-ink text-2xs font-bold whitespace-nowrap">Lawan</span>
        </div>
        <div className="absolute left-[29%] top-[19%] w-[7%] h-[22%] border-2 border-volt rounded-md" />
        <div className="absolute left-[60%] top-[21%] w-[7%] h-[21%] border-2 border-coral rounded-md" />
        <div className="absolute left-[36%] top-[40%] w-[16%] h-0.5 -rotate-[14deg] origin-left bg-[repeating-linear-gradient(90deg,#FBF7F1_0_6px,transparent_6px_12px)]" />
        <div className="absolute left-[51%] top-[34%] w-3 h-3 rounded-full bg-[#F5FF6B] shadow-[0_0_0_5px_rgba(245,255,107,0.3)]" />
        <div className="absolute left-3.5 top-3.5 flex gap-1.5">
          <span className="px-2.5 py-1 rounded-full bg-ink/85 text-xs font-semibold flex items-center gap-1.5">
            <span className="w-[7px] h-[7px] rounded-full bg-coral" />
            AI tracking
          </span>
          <span className="hidden sm:inline px-2.5 py-1 rounded-full bg-ink/85 text-xs font-semibold">4 pemain · 1 bola</span>
        </div>
      </div>

      <div className="hidden md:flex absolute -right-2 -top-6 w-[210px] rounded-2xl bg-snow text-ink p-3.5 shadow-pop flex-col gap-2.5">
        <div className="text-2xs font-bold tracking-[0.1em] text-ink/65">TAP ANGKA = TONTON</div>
        <StatRow a={4} label="Smash" b={7} />
        <StatRow a={9} label="Back wall" b={5} />
      </div>

      <div className="absolute -left-2 md:-left-5 -bottom-6 flex items-center gap-3 rounded-2xl bg-ink px-4 py-3 pl-3 shadow-pop">
        <span className="w-[52px] h-[52px] rounded-[14px] bg-volt text-ink flex items-center justify-center font-display font-bold text-[21px]">
          8.1
        </span>
        <div>
          <div className="font-bold">Rating AI</div>
          <div className="text-xs text-snow/70">Naik +0.4 dari match lalu</div>
        </div>
      </div>

      <div className="hidden lg:flex absolute right-4 -bottom-8 w-[250px] rounded-2xl bg-snow text-ink px-3.5 py-3 shadow-pop gap-2.5 items-start">
        <span className="w-7 h-7 flex-none rounded-lg bg-indigo flex items-center justify-center">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFD43B" strokeWidth="2" strokeLinecap="round">
            <path d="M12 3v3m0 12v3M3 12h3m12 0h3M6 6l2 2m8 8 2 2M6 18l2-2m8-8 2-2" />
          </svg>
        </span>
        <div className="text-caption leading-[1.45]">
          <b>AI Coach:</b> naik ke net bareng partner setelah lob yang dalam.
        </div>
      </div>
    </div>
  );
}

export function HeroAI() {
  return (
    <section aria-label="Basecamp AI" className="bg-indigo text-snow overflow-hidden">
      <div className="max-w-[1280px] mx-auto px-6 md:px-10 pt-14 md:pt-20 pb-20 md:pb-[72px] flex flex-wrap gap-12 items-center">
        <div className="flex-[1_1_440px] min-w-0">
          <div className="inline-flex items-center gap-2 py-1.5 pl-1.5 pr-3.5 rounded-full bg-snow/10 text-caption font-semibold">
            <span className="px-2.5 py-0.5 rounded-full bg-volt text-ink font-bold">BARU</span>
            Basecamp AI sudah aktif di court partner
          </div>
          <h1 className="m-0 mt-5 font-display font-bold text-[44px] sm:text-[60px] lg:text-[76px] leading-[0.98] tracking-[-0.035em]">
            Kamu main.
            <br />
            <span className="text-volt">AI</span> yang catat
            <br />
            semuanya.
          </h1>
          <p className="m-0 mt-5 max-w-[500px] text-base md:text-lg leading-prose text-snow/80">
            Setiap sesi direkam otomatis. AI kami melacak tiap pemain dan bola, menghitung tiap pukulan, lalu memberimu
            rating, heatmap, dan klip terbaik.
          </p>
          <div className="flex flex-wrap gap-3 mt-7">
            <Link
              href={BASECAMP_AI_LIVE ? "/ai" : "/agenda"}
              className="h-[54px] px-[26px] rounded-full bg-coral text-ink font-bold flex items-center no-underline transition-transform hover:scale-[1.02] active:scale-[0.98]"
            >
              {BASECAMP_AI_LIVE ? "Temukan match-mu" : "Lihat jadwal main"}
            </Link>
            <a
              href="#cara-kerja"
              className="h-[54px] px-[26px] rounded-full border border-snow text-snow font-semibold flex items-center gap-2.5 no-underline hover:border-volt hover:text-volt"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 4v16l13-8Z" />
              </svg>
              Cara kerjanya
            </a>
          </div>
          <div className="mt-6 text-caption text-snow/65">Start. Settle in. Level up. — sekarang dengan data.</div>
        </div>

        <div className="flex-[1_1_480px] min-w-0 relative pt-6 pr-0 md:pr-6 pb-10">
          <TrackingIllustration />
          <div className="mt-12 text-xs text-snow/55">Ilustrasi tampilan Basecamp AI</div>
        </div>
      </div>
    </section>
  );
}
