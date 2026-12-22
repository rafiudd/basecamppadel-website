"use client";

import { useEffect, useRef, useState } from "react";
import { BPS } from "@/content/bps2027";
import { quotaKey, rupiah, type BpsQuotaCounts } from "@/lib/bps";
import { RegistrationForm } from "./RegistrationForm";

/** The hash that opens the form: every "Daftar" link points here, and basecamppadel.id/bps#daftar opens it directly. */
export const REGISTER_HASH = "#daftar";

/**
 * Registration form in a native <dialog> (focus trap, Esc to close, top layer above the sticky bars).
 * Opens when the URL hash is #daftar, so plain `<a href="#daftar">` links work from server components.
 */
export function RegisterDialog({ counts }: { counts: BpsQuotaCounts }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sync = () => {
      const d = ref.current;
      if (!d) return;
      const want = window.location.hash === REGISTER_HASH;
      if (want && !d.open) {
        d.showModal();
        d.scrollTop = 0;
        setOpen(true);
      } else if (!want && d.open) d.close();
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  function onClose() {
    setOpen(false);
    // Drop #daftar without adding a history entry, so the next "Daftar" tap opens it again.
    if (window.location.hash === REGISTER_HASH) history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  const openEditions = BPS.editions.filter((e) => e.status === "open");
  const j = BPS.jersey;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-labelledby="bps-dialog-title"
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-[#F3ECE1] p-0 text-indigo backdrop:bg-indigo/70 backdrop:backdrop-blur-sm sm:m-auto sm:h-auto sm:max-h-[92dvh] sm:max-w-2xl sm:rounded-panel"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-indigo/10 bg-[#F3ECE1]/95 px-5 py-3 backdrop-blur">
        <div>
          <div className="text-2xs font-bold uppercase tracking-[0.14em] text-[#D9441F]">{BPS.shortName}</div>
          <h2 id="bps-dialog-title" className="font-display text-xl font-bold leading-tight">Daftar per pasangan</h2>
        </div>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-indigo/5 text-2xl leading-none text-indigo"
          aria-label="Tutup form pendaftaran"
        >
          ×
        </button>
      </div>

      <div className="px-5 pb-10 pt-4">
        <ul className="flex flex-wrap gap-2 text-sm">
          <li className="rounded-full bg-indigo px-3 py-1.5 font-semibold text-snow">{rupiah(BPS.fee.perPerson * 2)}/pasangan per edisi</li>
          <li className="rounded-full bg-win px-3 py-1.5 font-semibold text-white">Member {rupiah(BPS.fee.memberPerPerson * 2)}</li>
          <li className="rounded-full bg-white px-3 py-1.5 font-semibold">Jersey + nama termasuk</li>
          <li>
            <a href={j.sizeChart.src} target="_blank" rel="noopener" className="inline-block rounded-full border border-[#D9441F]/40 px-3 py-1.5 font-semibold text-[#D9441F]">
              Size chart ↗
            </a>
          </li>
        </ul>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {openEditions.flatMap((e) =>
            BPS.categories.map((c) => {
              const n = counts[quotaKey(e.key, c.key)] ?? 0;
              const full = n >= e.quota;
              return (
                <div key={`${e.key}-${c.key}`} className="rounded-card bg-white p-3">
                  <div className="text-caption text-indigo/60">{c.short} · {e.label.replace(" · Grand Final", "")}</div>
                  <div className={`font-display text-lg font-bold ${full ? "text-[#D9441F]" : ""}`}>{full ? "Penuh" : `${n}/${e.quota} terisi`}</div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-indigo/10">
                    <div className={`h-full rounded-full ${full ? "bg-[#D9441F]" : "bg-coral"}`} style={{ width: `${Math.min(100, (n / e.quota) * 100)}%` }} />
                  </div>
                </div>
              );
            }),
          )}
        </div>
        <div className="mt-6">{open && <RegistrationForm counts={counts} />}</div>
      </div>
    </dialog>
  );
}
