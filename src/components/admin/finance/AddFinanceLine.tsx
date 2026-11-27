"use client";

import { useState } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { NumberInput } from "@/components/ui/NumberInput";
import { softButtonClass } from "@/components/ui/Field";
import type { ActionState } from "@/lib/actionState";

/** "+ Tambah pengeluaran": a soft grey full-width button that opens the add form; it closes again after a successful add. */
export function AddFinanceLine({
  type,
  hidden,
  action,
}: {
  type: "expense" | "income";
  hidden: Record<string, string>;
  action: (state: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  const [open, setOpen] = useState(false);
  const expense = type === "expense";

  if (!open) {
    return (
      // a real (soft grey "add row") button, not a text link — the examples live in the form's placeholder
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${softButtonClass} w-full min-h-10 px-4`}
      >
        {expense ? "+ Tambah pengeluaran" : "+ Tambah pemasukan"}
      </button>
    );
  }

  return (
    <ActionForm action={action} successText={false} onSuccess={() => setOpen(false)} className="flex flex-wrap gap-2 items-end">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input type="hidden" name="type" value={type} />
      <div className="basis-full min-w-0">
        <div className="label">Nama</div>
        <input className="field" name="label" placeholder={expense ? "Bola, konsumsi, dll" : "Sponsor, sewa raket, dll"} required autoFocus />
      </div>
      <div className="flex-1 min-w-0">
        <div className="label">Nominal (Rp)</div>
        <NumberInput min={0} step={1000} name="amount" required />
      </div>
      <button type="submit" className="btn btn-volt min-h-11 px-4.5">Tambah</button>
      <button type="button" onClick={() => setOpen(false)} className="btn min-h-11 px-4.5">Batal</button>
    </ActionForm>
  );
}
