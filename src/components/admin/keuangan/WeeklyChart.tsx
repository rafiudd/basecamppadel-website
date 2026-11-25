import { formatRupiah } from "@/lib/format";
import { shortRupiah, type MonthRecap } from "@/lib/financeRecap";

/** Validated against the card surface (#221f30): in the dark lightness band, CVD-safe, ≥3:1 contrast. */
export const INCOME_COLOR = "#b08700";
export const EXPENSE_COLOR = "#7c6cd6";

const PLOT_H = 150;

/**
 * "Per minggu": income and expense side by side for each week of the month. Each week's income is
 * labeled above it; hover or focus a week for both amounts (the event table below is the full data).
 */
export function WeeklyChart({ weeks }: { weeks: MonthRecap["weeks"] }) {
  const max = Math.max(1, ...weeks.flatMap((w) => [w.income, w.expense]));
  const h = (v: number) => (v > 0 ? Math.max(4, Math.round((v / max) * PLOT_H)) : 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4 text-xs text-snow/75" aria-hidden="true">
        <Swatch color={INCOME_COLOR}>Pemasukan</Swatch>
        <Swatch color={EXPENSE_COLOR}>Pengeluaran</Swatch>
      </div>
      <div className="relative grid grid-cols-4 gap-2 border-b border-snow/15" style={{ height: PLOT_H + 28 }}>
        {weeks.map((w) => {
          const empty = w.events === 0;
          const summary = `${w.label}: pemasukan ${formatRupiah(w.income)}, pengeluaran ${formatRupiah(w.expense)}, ${w.events} event`;
          return (
            <div key={w.label} tabIndex={0} aria-label={summary} className="group relative flex flex-col items-center justify-end outline-none rounded-md focus-visible:ring-2 focus-visible:ring-volt hover:bg-snow/4">
              <span className={`text-xs font-semibold mb-1.5 ${empty ? "text-snow/45" : "text-snow"}`}>{empty ? "Belum ada" : shortRupiah(w.income)}</span>
              <div className="flex items-end gap-0.5">
                <Bar height={h(w.income)} color={INCOME_COLOR} />
                <Bar height={h(w.expense)} color={EXPENSE_COLOR} />
              </div>
              {!empty && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute bottom-full mb-1 z-10 hidden group-hover:flex group-focus-visible:flex flex-col gap-1 whitespace-nowrap rounded-lg bg-ink px-3 py-2 text-xs shadow-lg ring-1 ring-snow/15"
                >
                  <span className="font-semibold text-snow">{w.label} · {w.events} event</span>
                  <span className="flex items-center gap-1.5 text-snow/80"><Dot color={INCOME_COLOR} />Pemasukan <b className="text-snow ml-auto pl-3">{formatRupiah(w.income)}</b></span>
                  <span className="flex items-center gap-1.5 text-snow/80"><Dot color={EXPENSE_COLOR} />Pengeluaran <b className="text-snow ml-auto pl-3">{formatRupiah(w.expense)}</b></span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-4 gap-2 -mt-2 text-xs text-snow/65 text-center" aria-hidden="true">
        {weeks.map((w) => <span key={w.label}>{w.label}</span>)}
      </div>
    </div>
  );
}

function Bar({ height, color }: { height: number; color: string }) {
  return <span className="block w-5 md:w-7 rounded-t" style={{ height, background: color }} />;
}

function Dot({ color }: { color: string }) {
  return <span className="inline-block w-2.5 h-2.5 rounded-sm flex-none" style={{ background: color }} />;
}

function Swatch({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <Dot color={color} />
      {children}
    </span>
  );
}
