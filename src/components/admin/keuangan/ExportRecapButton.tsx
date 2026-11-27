"use client";

import { useState } from "react";
import { toast } from "@/components/ui/Toast";
import { generateFinanceRecapExcel } from "@/lib/financeExcel";
import type { MonthRecap, RecapEvent } from "@/lib/financeRecap";

/** "Unduh Excel": the shown month as an .xlsx file (built in the browser, xlsx loaded on click). */
export function ExportRecapButton({ month, events, recap }: { month: string; events: RecapEvent[]; recap: MonthRecap }) {
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const data = await generateFinanceRecapExcel(month, events, recap);
      const url = URL.createObjectURL(new Blob([data as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `Rekap-Keuangan-${month}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Gagal membuat file Excel. Coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={download} disabled={busy || events.length === 0} className="btn min-h-11 whitespace-nowrap disabled:opacity-50">
      {busy ? "Menyiapkan…" : "Unduh Excel"}
    </button>
  );
}
