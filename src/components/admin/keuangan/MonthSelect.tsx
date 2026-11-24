"use client";

import { useRouter } from "next/navigation";
import { monthLabel, shiftMonth } from "@/lib/financeRecap";

/** "Bulan" dropdown of the recap: the last 12 months up to 3 ahead (plus the shown month if it's further). */
export function MonthSelect({ month, current }: { month: string; current: string }) {
  const router = useRouter();
  const months = Array.from({ length: 16 }, (_, i) => shiftMonth(current, 3 - i));
  if (!months.includes(month)) months.push(month);
  months.sort().reverse();

  return (
    <label className="flex flex-col">
      <span className="sr-only">Bulan</span>
      <select
        value={month}
        onChange={(e) => router.push(`/admin/keuangan?month=${e.target.value}`)}
        className="field min-h-11 min-w-44 font-display font-bold"
      >
        {months.map((m) => (
          <option key={m} value={m}>{monthLabel(m)}</option>
        ))}
      </select>
    </label>
  );
}
