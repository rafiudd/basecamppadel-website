"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Horizontal snap slider with a scroll progress bar and (md+) prev/next arrows.
 * Children should be fixed-width, `shrink-0 snap-start` items. The scroller bleeds to the
 * screen edge on mobile (`-mx-6 px-6`, matching the page container's padding).
 * Bar and arrows hide themselves when everything already fits.
 */
export function HSlider({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState({ progress: 0, thumb: 1, atStart: true, atEnd: true });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setState({
      progress: max > 0 ? el.scrollLeft / max : 0,
      thumb: el.scrollWidth > 0 ? Math.min(1, el.clientWidth / el.scrollWidth) : 1,
      atStart: el.scrollLeft <= 2,
      atEnd: el.scrollLeft >= max - 2,
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [update]);

  const step = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };

  const overflow = state.thumb < 1;
  const arrow =
    "w-10 h-10 rounded-full border border-ink/15 bg-snow text-ink flex items-center justify-center text-lg hover:bg-ink hover:text-snow transition-colors disabled:opacity-30 disabled:pointer-events-none";

  return (
    <div className="flex flex-col gap-4">
      <div
        ref={ref}
        onScroll={update}
        role="region"
        aria-label={label}
        className="-mx-6 px-6 scroll-px-6 md:mx-0 md:px-0 md:scroll-px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>

      {overflow && (
        <div className="flex items-center gap-4">
          <div className="relative flex-1 h-1 rounded-full bg-ink/10 overflow-hidden" aria-hidden>
            <div
              className="absolute inset-y-0 rounded-full bg-ink transition-[left] duration-150"
              style={{ width: `${state.thumb * 100}%`, left: `${state.progress * (1 - state.thumb) * 100}%` }}
            />
          </div>
          <div className="hidden md:flex gap-2">
            <button type="button" aria-label="Sebelumnya" className={arrow} disabled={state.atStart} onClick={() => step(-1)}>
              ←
            </button>
            <button type="button" aria-label="Berikutnya" className={arrow} disabled={state.atEnd} onClick={() => step(1)}>
              →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
