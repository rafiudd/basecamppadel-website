import { InlineDelete } from "@/components/admin/InlineDelete";
import { Badge } from "@/components/ui/Badge";
import { AddFinanceLine } from "./AddFinanceLine";
import { formatRupiah } from "@/lib/format";
import type { ActionState } from "@/lib/actionState";
import type { AutoLine } from "@/lib/eventFinance";

/** Building blocks shared by the event Keuangan tab, the class schedule Keuangan and the monthly recap. */

type Action = (state: ActionState, fd: FormData) => Promise<ActionState>;

export const FINANCE_CARD = "bg-ink-2 rounded-2xl p-5 flex flex-col gap-3";
/** A titled section of the monthly recap (chart, per type, table). */
export const RECAP_SECTION = "bg-ink-2 rounded-2xl p-5 flex flex-col gap-4";
const ROW = "flex items-center justify-between gap-3 py-2 border-b border-snow/8 last:border-b-0";

/** A money total with its caption: "PEMASUKAN / Rp630.000 / 7 pemain × Rp90.000". */
export function FinanceStat({ label, value, sub, tone = "text-snow" }: { label: string; value: number; sub: string; tone?: string }) {
  return (
    <div className="bg-ink-2 rounded-2xl p-4 flex flex-col gap-1 min-w-0">
      <span className="text-xs tracking-caps uppercase text-snow/65">{label}</span>
      <span className={`font-display font-bold text-xl md:text-2xl ${tone}`}>{formatRupiah(value)}</span>
      <span className="text-xs text-snow/60 truncate" title={sub}>{sub}</span>
    </div>
  );
}

/** "LABA BERSIH": volt when in profit, red at a loss, with the margin. */
export function NetStat({ net, marginPct }: { net: number; marginPct: number | null }) {
  return (
    <FinanceStat
      label="Laba bersih"
      value={net}
      sub={marginPct === null ? "Belum ada pemasukan" : `Margin ${marginPct}%`}
      tone={net >= 0 ? "text-volt" : "text-loss"}
    />
  );
}

/** "Lapangan, coach, bola": what an expense total is made of. */
export function expenseHint(autoLines: AutoLine[], manual: { label: string }[]) {
  const parts = [...autoLines.map((l) => (l.label.startsWith("Fee coach") ? "coach" : "lapangan")), ...manual.map((t) => t.label.toLowerCase())];
  const text = [...new Set(parts)].join(", ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Belum ada";
}

/**
 * "Pengeluaran" / "Pemasukan lain" card: computed lines (marked "otomatis"), manual lines with delete,
 * the total, and "+ Tambah" (AddFinanceLine). `hidden` = the owner's id field(s) the add action needs (event_id / schedule_id).
 */
export function FinanceLines({
  title,
  type,
  autoLines,
  items,
  hidden,
  addAction,
  deleteAction,
}: {
  title: string;
  type: "expense" | "income";
  autoLines: AutoLine[];
  items: { id: string; label: string; amount: number }[];
  hidden: Record<string, string>;
  addAction: Action;
  deleteAction: Action;
}) {
  const total = [...autoLines, ...items].reduce((s, l) => s + l.amount, 0);
  return (
    <div className={FINANCE_CARD}>
      <div className="font-display font-bold text-lg">{title}</div>

      <div className="flex flex-col">
        {autoLines.map((l) => (
          <div key={l.label} className={ROW}>
            <span className="text-sm text-snow/85 min-w-0">
              {l.label} <Badge tone="faint">otomatis</Badge>
            </span>
            <span className="font-semibold text-sm flex-none">{formatRupiah(l.amount)}</span>
          </div>
        ))}
        {items.map((t) => (
          <div key={t.id} className={ROW}>
            <span className="text-sm text-snow/85 min-w-0 wrap-break-word">{t.label}</span>
            <div className="flex items-center gap-2 flex-none">
              <span className="font-semibold text-sm">{formatRupiah(t.amount)}</span>
              <InlineDelete action={deleteAction} id={t.id} name={t.label} noun={type === "expense" ? "pengeluaran" : "pemasukan"} />
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-baseline justify-between gap-3 pt-2 border-t border-snow/15">
        <span className="text-sm font-semibold text-snow/75">Total</span>
        <span className="font-display font-bold">{formatRupiah(total)}</span>
      </div>

      <AddFinanceLine type={type} hidden={hidden} action={addAction} />
    </div>
  );
}
