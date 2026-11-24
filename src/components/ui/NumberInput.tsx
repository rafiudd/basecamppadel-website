"use client";

import { useRef } from "react";
import { ChevronDownIcon } from "./icons";

/**
 * <input type="number"> with the app's own ▲/▼ buttons instead of the browser spinner. Still a plain
 * input: it posts with forms, keeps min/max/step, and arrow keys work. The buttons use stepUp/stepDown
 * and fire an `input` event, so a controlled `onChange` sees the new value too. `className` styles
 * the input (default `.field`).
 */
export function NumberInput({ className = "field", disabled, ...input }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const ref = useRef<HTMLInputElement>(null);
  const step = (up: boolean) => {
    const el = ref.current;
    if (!el || el.disabled || el.readOnly) return;
    if (up) el.stepUp();
    else el.stepDown();
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.focus();
  };
  const btn =
    "flex-1 w-7 flex items-center justify-center border-none bg-transparent p-0 text-snow/55 hover:text-snow hover:bg-snow/10 active:bg-snow/16 disabled:opacity-40 disabled:hover:bg-transparent cursor-pointer";

  return (
    <span className="relative block">
      <input ref={ref} type="number" disabled={disabled} className={`${className} no-spinner pr-9!`} {...input} />
      <span className="absolute right-1 top-1 bottom-1 flex flex-col rounded-md overflow-hidden">
        <button type="button" tabIndex={-1} aria-label="Tambah" disabled={disabled} onClick={() => step(true)} className={btn}>
          <ChevronDownIcon size={12} className="rotate-180" />
        </button>
        <button type="button" tabIndex={-1} aria-label="Kurangi" disabled={disabled} onClick={() => step(false)} className={btn}>
          <ChevronDownIcon size={12} />
        </button>
      </span>
    </span>
  );
}
