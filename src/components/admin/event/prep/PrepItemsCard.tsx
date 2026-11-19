"use client";

import { useState } from "react";
import { inputClass, labelClass } from "@/components/ui/Field";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import { MAX_PREP_ITEMS, newItemId, type PrepItem } from "@/lib/eventPrep";
import { PrepCard } from "./PrepCard";

/** "Alat pendukung": equipment checklist, each item ticked off with a PIC from the team list. */
export function PrepItemsCard({ items, ready, picOptions, onChange }: { items: PrepItem[]; ready: boolean; picOptions: string[]; onChange: (items: PrepItem[]) => void }) {
  const [draft, setDraft] = useState("");
  const doneCount = items.filter((i) => i.done).length;
  const update = (id: string, patch: Partial<PrepItem>) => onChange(items.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const full = items.length >= MAX_PREP_ITEMS;
  const add = () => {
    const label = draft.trim();
    if (!label || full) return;
    onChange([...items, { id: newItemId(), label, done: false, pic: "" }]);
    setDraft("");
  };

  return (
    <PrepCard title="Alat pendukung" ready={ready} badge={items.length ? `${doneCount} dari ${items.length} siap` : "Belum diisi"}>
      {items.length > 0 && (
        <ul className="list-none m-0 p-0 flex flex-col">
          {items.map((it) => (
            <li key={it.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 border-t border-snow/8 first:border-t-0">
              <label className="flex items-center gap-2.5 min-h-11 cursor-pointer flex-1 basis-56 min-w-0">
                <input type="checkbox" checked={it.done} onChange={(e) => update(it.id, { done: e.target.checked })} className="w-5 h-5 accent-volt flex-none" />
                <span className={`text-sm truncate ${it.done ? "text-snow/60 line-through" : "text-snow"}`}>{it.label}</span>
              </label>
              <div className="flex items-center gap-2 flex-1 basis-44 sm:flex-none sm:w-56">
                <select
                  value={it.pic}
                  onChange={(e) => update(it.id, { pic: e.target.value })}
                  aria-label={`PIC ${it.label}`}
                  className={`${inputClass} min-h-10! py-2 ${it.pic ? "" : "text-snow/60"}`}
                >
                  <option value="">— PIC —</option>
                  {/* a name no longer in the team list (left, renamed) stays selectable so it isn't lost */}
                  {(it.pic && !picOptions.includes(it.pic) ? [it.pic, ...picOptions] : picOptions).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onChange(items.filter((i) => i.id !== it.id))}
                  aria-label={`Hapus ${it.label}`}
                  className="w-10 h-10 flex-none rounded-lg bg-transparent border-none text-snow/60 hover:text-loss flex items-center justify-center p-0"
                >
                  <TrashIcon />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2 items-end">
        <label className="flex-1 min-w-0">
          <span className={labelClass}>Tambah alat</span>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            // Enter adds the item instead of submitting the surrounding form
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder="Banner, TV + stand, bola 3 kaleng…"
            maxLength={80}
            disabled={full}
            className={inputClass}
          />
        </label>
        <button type="button" onClick={add} disabled={!draft.trim() || full} className="btn min-h-11 px-4 flex items-center gap-1.5 disabled:opacity-40">
          <PlusIcon /> Tambah
        </button>
      </div>
    </PrepCard>
  );
}
