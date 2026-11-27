"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MONTHS_SHORT, monthLabel, monthYear, recapHref, toMonth } from "@/lib/financeRecap";
import { Skeleton } from "@/components/ui/Skeleton";
import { softButtonClass } from "@/components/ui/Field";

/** How long the month grid shows its skeleton after a year change — the labels repeat every year, so
 *  without it the switch looks like nothing happened. */
const YEAR_SWITCH_MS = 250;

/**
 * "Bulan" picker of the recap: a button that opens a dark popover with a year stepper and a 4×3 month grid
 * (the shown month in volt, this month ringed). Picking a month navigates to `?month=`.
 */
export function MonthSelect({ month, current }: { month: string; current: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => monthYear(month));
  const [switching, setSwitching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const stepYear = (by: number) => {
    setYear((y) => y + by);
    setSwitching(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSwitching(false), YEAR_SWITCH_MS);
  };

  /** Close; keyboard closes (Escape, picking a month) hand focus back to the trigger. */
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  // on open, move focus into the dialog: the shown month, else the first month
  useEffect(() => {
    if (!open) return;
    const d = dialogRef.current;
    (d?.querySelector<HTMLButtonElement>("[aria-current]") ?? d?.querySelector<HTMLButtonElement>("[data-month]"))?.focus();
  }, [open]);

  // close on a click outside or Escape; Tab / Shift+Tab cycle inside the dialog (focus trap)
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(dialogRef.current.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = dialogRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open) {
      setYear(monthYear(month)); // reopen on the shown month's year
      setSwitching(false);
    }
    setOpen((o) => !o);
  };

  const go = (m: string) => {
    close(true);
    if (m !== month) router.push(recapHref(m));
  };

  const yearBtn =
    "w-8 h-8 rounded-lg border-none bg-transparent text-snow/75 hover:bg-snow/8 hover:text-snow cursor-pointer text-lg leading-none";

  return (
    <div ref={ref} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Bulan: ${monthLabel(month)}`}
        className="field min-h-11 min-w-44 font-display font-bold flex items-center justify-between gap-3 cursor-pointer text-left"
      >
        {monthLabel(month)}
        <span aria-hidden="true" className={`text-snow/60 text-xs transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>

      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-label="Pilih bulan"
          className="absolute left-0 top-full mt-2 z-50 w-68 bg-ink-3 border border-snow/12 rounded-card p-3 shadow-pop flex flex-col gap-3"
        >
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => stepYear(-1)} aria-label="Tahun sebelumnya" className={yearBtn}>‹</button>
            <span className="font-display font-bold tabular-nums">{year}</span>
            <button type="button" onClick={() => stepYear(1)} aria-label="Tahun berikutnya" className={yearBtn}>›</button>
          </div>

          <div className="grid grid-cols-4 gap-1.5" aria-busy={switching}>
            {MONTHS_SHORT.map((label, i) => {
              if (switching) return <Skeleton key={i} tone="dark" className="h-10" />;
              const m = toMonth(year, i);
              const selected = m === month;
              const isNow = m === current;
              return (
                <button
                  key={m}
                  data-month={m}
                  type="button"
                  onClick={() => go(m)}
                  aria-current={selected ? "date" : undefined}
                  className={`h-10 rounded-lg border-none text-sm font-semibold cursor-pointer ${
                    selected
                      ? "bg-volt text-ink"
                      : `bg-transparent text-snow/85 hover:bg-snow/8 hover:text-snow ${isNow ? "ring-1 ring-inset ring-volt/60" : ""}`
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => go(current)}
            className={`${softButtonClass} h-9 text-xs uppercase tracking-caps`}
          >
            Bulan ini
          </button>
        </div>
      )}
    </div>
  );
}
