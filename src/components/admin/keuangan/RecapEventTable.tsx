"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Pagination } from "@/components/ui/Pagination";
import { SortableTh } from "@/components/ui/SortableTh";
import { SortSelect } from "@/components/ui/SortSelect";
import { formatRupiah } from "@/lib/format";
import { RECAP_SECTION } from "@/components/admin/finance/FinanceParts";
import { monthName, RECAP_TYPE_LABEL, RECAP_UNIT, shortDate, sortRecapRows, type RecapEvent, type RecapSortKey } from "@/lib/financeRecap";

const PAGE_SIZE = 10;

/** Sortable columns: label, sort key, right-aligned (money) or not, and the first direction on click. */
const COLUMNS: { key: RecapSortKey; label: string; right?: boolean; firstDir: 1 | -1 }[] = [
  { key: "date", label: "Tanggal", firstDir: 1 },
  { key: "title", label: "Event", firstDir: 1 },
  { key: "unpaid", label: "Pembayaran", firstDir: -1 },
  { key: "income", label: "Pemasukan", right: true, firstDir: -1 },
  { key: "expense", label: "Pengeluaran", right: true, firstDir: -1 },
  { key: "net", label: "Laba", right: true, firstDir: -1 },
];

/** Desktop table: the "No." column + the sortable ones. */
const TABLE_COLS = COLUMNS.length + 1;
/** The total row's label covers every column before the first figure (No. · Tanggal · Event). */
const TOTAL_LABEL_SPAN = COLUMNS.findIndex((c) => c.key === "unpaid") + 1;

/** Phone: column + direction in one select value, "key:dir". */
type MobileSort = `${RecapSortKey}:${1 | -1}`;
const MOBILE_SORTS: { value: MobileSort; label: string }[] = [
  { value: "date:1", label: "Tanggal terlama" },
  { value: "date:-1", label: "Tanggal terbaru" },
  { value: "income:-1", label: "Pemasukan terbesar" },
  { value: "expense:-1", label: "Pengeluaran terbesar" },
  { value: "net:-1", label: "Laba terbesar" },
  { value: "net:1", label: "Laba terkecil" },
  { value: "unpaid:-1", label: "Belum dibayar terbanyak" },
];

const sub = (e: RecapEvent) => [RECAP_TYPE_LABEL[e.type], e.detail, `${e.payers} ${RECAP_UNIT[e.type]}`].filter(Boolean).join(" · ");
const money = (n: number) => <span className={n < 0 ? "text-loss" : ""}>{formatRupiah(n)}</span>;

function PaymentBadge({ e }: { e: RecapEvent }) {
  if (e.unpaidCount > 0) return <Badge tone="coral">{e.unpaidCount} belum bayar</Badge>;
  if (e.payers === 0 || e.income === 0) return <Badge tone="faint">—</Badge>;
  return <Badge tone="win">Lunas semua</Badge>;
}

/** "Semua event {bulan}": every row of the month, sortable per column, 10 per page; the totals are the whole month's. */
export function RecapEventTable({
  month,
  events,
  recap,
}: {
  month: string;
  events: RecapEvent[];
  recap: { income: number; expense: number; net: number; unpaidAmount: number };
}) {
  const [sort, setSort] = useState<{ key: RecapSortKey; dir: 1 | -1 }>({ key: "date", dir: 1 });
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(events.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const offset = (current - 1) * PAGE_SIZE; // numbering continues across pages
  const rows = sortRecapRows(events, sort.key, sort.dir).slice(offset, offset + PAGE_SIZE);

  const sortBy = (key: RecapSortKey, dir?: 1 | -1) => {
    const col = COLUMNS.find((c) => c.key === key)!;
    setSort((s) => ({ key, dir: dir ?? (s.key === key ? (s.dir === 1 ? -1 : 1) : col.firstDir) }));
    setPage(1);
  };

  return (
    <section className={RECAP_SECTION} aria-label="Semua event">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 font-display font-bold text-lg">Semua event {monthName(month)}</h2>
        {/* phone: no column headers, so the sort is a select */}
        <SortSelect
          value={`${sort.key}:${sort.dir}` as MobileSort}
          options={MOBILE_SORTS}
          onChange={(v) => {
            const [key, dir] = v.split(":");
            sortBy(key as RecapSortKey, Number(dir) as 1 | -1);
          }}
          className="md:hidden"
        />
      </div>

      {/* desktop: table */}
      <table className="hidden md:table w-full border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs text-snow/65 uppercase tracking-table">
            <th className="py-2 pl-2 pr-4 w-14 text-left font-semibold">No.</th>
            {COLUMNS.map((c) => (
              <SortableTh
                key={c.key}
                label={c.label}
                active={sort.key === c.key}
                dir={sort.dir}
                onSort={() => sortBy(c.key)}
                className={`py-2 pr-3 ${c.right ? "text-right" : ""}`}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((e, i) => (
            <tr key={e.id} className="border-t border-snow/8 hover:bg-snow/4">
              <td className="py-3 pl-2 pr-4 font-semibold text-snow/70 tabular-nums">{offset + i + 1}</td>
              <td className="py-3 pr-3 text-snow/70 whitespace-nowrap">{shortDate(e.date)}</td>
              <td className="py-3 pr-3">
                <Link href={e.href} className="no-underline text-snow hover:text-volt font-semibold">
                  {[e.title, e.venue].filter(Boolean).join(" · ")}
                </Link>
                <div className="text-xs text-snow/60">{sub(e)}</div>
              </td>
              <td className="py-3 pr-3 whitespace-nowrap"><PaymentBadge e={e} /></td>
              <td className="py-3 pr-3 text-right whitespace-nowrap">{money(e.income)}</td>
              <td className="py-3 pr-3 text-right whitespace-nowrap">{money(e.expense)}</td>
              <td className="py-3 pr-3 text-right whitespace-nowrap font-semibold">{money(e.net)}</td>
            </tr>
          ))}
        </tbody>
        {/* month total: a spacer + tinted band so it reads as a summary, not an 11th event row */}
        <tfoot>
          <tr aria-hidden="true">
            <td colSpan={TABLE_COLS} className="h-2 p-0 border-t border-snow/8" />
          </tr>
          <tr className="bg-snow/6">
            <td className="py-3 pl-3 pr-3" colSpan={TOTAL_LABEL_SPAN}>
              <div className="text-2xs font-bold uppercase tracking-caps text-snow/55">Total {monthName(month)}</div>
              <div className="font-bold">{events.length} event</div>
            </td>
            <td className={`py-3 pr-3 text-sm font-semibold whitespace-nowrap ${recap.unpaidAmount > 0 ? "text-coral-pale" : "text-win-soft"}`}>
              {recap.unpaidAmount > 0 ? `${formatRupiah(recap.unpaidAmount)} belum masuk` : "Semua lunas"}
            </td>
            <td className="py-3 pr-3 text-right whitespace-nowrap font-semibold">{money(recap.income)}</td>
            <td className="py-3 pr-3 text-right whitespace-nowrap font-semibold">{money(recap.expense)}</td>
            <td className="py-3 pr-3 text-right whitespace-nowrap font-bold">{money(recap.net)}</td>
          </tr>
        </tfoot>
      </table>

      {/* phone: cards */}
      <div className="md:hidden flex flex-col gap-2">
        {rows.map((e, i) => (
          <Link key={e.id} href={e.href} className="no-underline text-snow rounded-xl bg-snow/5 p-3.5 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-3">
              <span className="flex flex-col gap-0.5 min-w-0">
                <span className="font-semibold">
                  <span className="text-snow/70 tabular-nums mr-2">{offset + i + 1}</span>
                  {e.title}
                </span>
                <span className="text-xs text-snow/60">{shortDate(e.date)} · {sub(e)}</span>
              </span>
              <PaymentBadge e={e} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <span className="flex flex-col"><span className="text-snow/60">Masuk</span>{money(e.income)}</span>
              <span className="flex flex-col"><span className="text-snow/60">Keluar</span>{money(e.expense)}</span>
              <span className="flex flex-col font-semibold"><span className="text-snow/60 font-normal">Laba</span>{money(e.net)}</span>
            </div>
          </Link>
        ))}
        <div className="mt-1 rounded-xl bg-snow/6 px-3.5 py-3 flex items-end justify-between gap-3 text-sm">
          <span className="flex flex-col">
            <span className="text-2xs font-bold uppercase tracking-caps text-snow/55">Total laba {monthName(month)}</span>
            <span className="text-xs text-snow/65">{events.length} event</span>
          </span>
          <span className="font-bold">{money(recap.net)}</span>
        </div>
      </div>

      <Pagination page={current} totalPages={totalPages} onChange={setPage} />
    </section>
  );
}
