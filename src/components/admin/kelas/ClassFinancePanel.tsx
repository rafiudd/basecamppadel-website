"use client";

import { FinanceLines, FinanceStat, NetStat, expenseHint } from "@/components/admin/finance/FinanceParts";
import { addClassTransaction, deleteClassTransaction } from "@/app/admin/kelas/finance-actions";
import type { ClassFinance } from "@/lib/classFinance";
import { formatRupiah } from "@/lib/format";

/** Keuangan of the selected class schedule: totals, computed and manual lines (data from loadClassFinances). */
export function ClassFinancePanel({ scheduleId, datesLabel, finance }: { scheduleId: string; datesLabel: string; finance: ClassFinance }) {
  const { summary } = finance;
  const lineProps = { hidden: { schedule_id: scheduleId }, addAction: addClassTransaction, deleteAction: deleteClassTransaction };

  return (
    <section className="bg-[#1F1C2B] rounded-2xl p-5 flex flex-col gap-4" aria-label="Keuangan jadwal">
      <div className="flex flex-col gap-1">
        <h2 className="font-display font-bold text-lg text-snow m-0">Keuangan · {datesLabel}</h2>
        <p className="m-0 text-xs text-snow/60">Ikut dihitung di menu Keuangan, bulan sesuai sesi pertama.</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FinanceStat label="Potensi pemasukan" value={summary.income} sub={`${finance.payers} peserta × ${formatRupiah(finance.price)}`} />
        <FinanceStat label="Sudah diterima" value={summary.received} sub={`${summary.paidCount} dari ${finance.payers} lunas`} />
        <FinanceStat label="Pengeluaran" value={summary.expense} sub={expenseHint(finance.autoExpenses, finance.expenses)} />
        <NetStat net={summary.net} marginPct={summary.marginPct} />
      </div>

      {finance.noCourtData && (
        <p className="m-0 rounded-xl bg-snow/6 px-3.5 py-2.5 text-xs text-snow/70">
          Jadwal ini dibuat sebelum ada pilihan tanggal dan court, jadi sewa lapangan belum dihitung. Catat lewat Pengeluaran kalau perlu.
        </p>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <FinanceLines title="Pengeluaran" type="expense" autoLines={finance.autoExpenses} items={finance.expenses} {...lineProps} />
        <FinanceLines title="Pemasukan lain" type="income" autoLines={[finance.autoIncome]} items={finance.income} {...lineProps} />
      </div>
    </section>
  );
}
