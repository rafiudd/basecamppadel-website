"use client";

import { useEffect, useRef, useState } from "react";
import { WhatsAppGlyph } from "./WhatsAppGlyph";

/** Days/hours/minutes/seconds to `to`. Renders dashes on the server so the HTML matches before hydration. */
export function Countdown({ to, doneLabel = "Hari ini!" }: { to: string; doneLabel?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  const left = now === null ? null : Math.max(0, new Date(to).getTime() - now);
  if (left === 0) return <div className="font-display text-2xl font-bold text-yellow">{doneLabel}</div>;
  const parts =
    left === null
      ? ["––", "––", "––", "––"]
      : [Math.floor(left / 86_400_000), Math.floor(left / 3_600_000) % 24, Math.floor(left / 60_000) % 60, Math.floor(left / 1000) % 60].map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, "0")));
  const units = ["hari", "jam", "menit", "detik"];
  return (
    <div className="flex gap-2" aria-label="Hitung mundur ke Edisi 1" role="timer">
      {parts.map((p, i) => (
        <div key={units[i]} className="min-w-[64px] rounded-tile bg-white/10 px-2 py-2 text-center backdrop-blur-sm">
          <div className="font-display text-2xl font-bold tabular-nums text-snow sm:text-3xl">{p}</div>
          <div className="text-3xs font-semibold uppercase tracking-caps text-snow/60">{units[i]}</div>
        </div>
      ))}
    </div>
  );
}

/** Sticky top bar: logo + section links, the link of the section in view highlighted. */
export function SectionNav({ links }: { links: { id: string; label: string }[] }) {
  const [active, setActive] = useState<string>("");
  useEffect(() => {
    const els = links.map((l) => document.getElementById(l.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActive(vis.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [links]);
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // Keep the active link in view by scrolling the strip only (scrollIntoView would move the page too).
    const nav = navRef.current;
    const link = nav?.querySelector<HTMLElement>(`[data-nav="${active}"]`);
    if (nav && link) nav.scrollTo({ left: link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);
  return (
    <nav ref={navRef} aria-label="Bagian halaman" className="relative flex gap-0 [mask-image:linear-gradient(to_right,transparent,black_14px,black_calc(100%-14px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden overflow-x-auto">
      {links.map((l) => (
        <a
          key={l.id}
          href={`#${l.id}`}
          data-nav={l.id}
          aria-current={active === l.id ? "true" : undefined}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition-colors ${active === l.id ? "border-coral text-snow" : "border-transparent text-snow/60 hover:text-snow"}`}
        >
          {l.label}
        </a>
      ))}
    </nav>
  );
}

/** Phone-only bottom bar with "Daftar Sekarang", hidden while the form itself is on screen. Plus the floating WhatsApp button. */
export function MobileCta({ registerHref, whatsappHref }: { registerHref: string; whatsappHref: string }) {
  const [heroCtaVisible, setHeroCtaVisible] = useState(true);
  useEffect(() => {
    const el = document.getElementById("hero-cta");
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setHeroCtaVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // The bar shows once the hero's own button is off screen. The form opens in a dialog above it.
  const showBar = !heroCtaVisible;
  return (
    <>
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat panitia via WhatsApp"
        tabIndex={heroCtaVisible ? -1 : 0}
        className={`fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_8px_24px_-6px_rgba(0,0,0,0.45)] transition-all md:bottom-6 ${showBar ? "bottom-24" : "bottom-5"} ${heroCtaVisible ? "pointer-events-none scale-75 opacity-0" : "opacity-100"}`}
      >
        <WhatsAppGlyph className="h-7 w-7" />
      </a>
      <div
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-indigo/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur transition-transform md:hidden ${showBar ? "translate-y-0" : "translate-y-full"}`}
        aria-hidden={!showBar}
      >
        <a href={registerHref} tabIndex={showBar ? 0 : -1} className="block w-full rounded-full bg-coral py-3.5 text-center font-display text-lg font-bold text-white">
          Daftar Sekarang
        </a>
      </div>
    </>
  );
}

/** Counts up to `value` once on load (renders the final value on the server and with reduced motion). */
export function CountUp({ value, prefix = "", suffix = "", ms = 1400 }: { value: number; prefix?: string; suffix?: string; ms?: number }) {
  const [n, setN] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const start = performance.now() + 500;
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - start) / ms));
      setN(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return (
    <span className="tabular-nums">
      {prefix}
      {n}
      {suffix}
    </span>
  );
}
