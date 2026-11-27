import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { FinanceStat, NetStat, RECAP_SECTION } from "@/components/admin/finance/FinanceParts";
import { WeeklyChart } from "@/components/admin/keuangan/WeeklyChart";
import { ExportRecapButton } from "@/components/admin/keuangan/ExportRecapButton";
import { MonthSelect } from "@/components/admin/keuangan/MonthSelect";
import { RecapEventTable } from "@/components/admin/keuangan/RecapEventTable";
import { formatRupiah } from "@/lib/format";
import { monthLabel, monthName, parseMonth, recapHref, shiftMonth } from "@/lib/financeRecap";
import { loadMonthRecap } from "./_recap";

/** Keuangan: income, expense and profit of every Mabar and Kompetisi event and every Kelas schedule, per month. */
export default async function KeuanganPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const thisMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date()).slice(0, 7);
  const month = parseMonth((await searchParams).month, thisMonth);
  const supabase = await createClient();
  const { events, recap } = await loadMonthRecap(supabase, month);
  const prevLabel = monthName(shiftMonth(month, -1));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Keuangan"
        description="Pemasukan, pengeluaran, dan laba semua event (Mabar, Kompetisi) dan Kelas per bulan."
      />

      {/* month nav on the left, export on the same row so both line up */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthNav month={month} current={thisMonth} />
        <ExportRecapButton month={month} events={events} recap={recap} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <FinanceStat
          label="Pemasukan"
          value={recap.income}
          sub={[`${events.length} event`, recap.incomeChangePct !== null && changeText(recap.incomeChangePct, prevLabel)].filter(Boolean).join(" · ")}
        />
        <FinanceStat label="Pengeluaran" value={recap.expense} sub="Lapangan, coach, dan pengeluaran lain" />
        <NetStat net={recap.net} marginPct={recap.marginPct} />
        <FinanceStat
          label="Belum dibayar"
          value={recap.unpaidAmount}
          sub={recap.unpaidPlayers ? `${recap.unpaidPlayers} peserta di ${recap.unpaidEvents} event` : "Semua lunas"}
          tone={recap.unpaidAmount > 0 ? "text-coral-soft" : "text-snow"}
        />
      </div>

      {events.length === 0 ? (
        <div className={`${RECAP_SECTION} items-center text-center py-12`}>
          <p className="m-0 font-semibold">Belum ada event atau kelas di {monthLabel(month)}.</p>
          <p className="m-0 text-sm text-snow/65">Event masuk ke rekap bulan sesuai tanggal event-nya, kelas sesuai sesi pertamanya.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-5">
            <section className={RECAP_SECTION} aria-label="Per minggu">
              <h2 className="m-0 font-display font-bold text-lg">Per minggu</h2>
              <WeeklyChart weeks={recap.weeks} />
            </section>
            <section className={RECAP_SECTION} aria-label="Per jenis event">
              <h2 className="m-0 font-display font-bold text-lg">Per jenis event</h2>
              <div className="flex flex-col">
                {recap.byType.map((t) => (
                  <div key={t.type} className="flex items-baseline justify-between gap-3 py-3 border-b border-snow/8 last:border-b-0">
                    <span className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-semibold">{t.label}</span>
                      <span className="text-xs text-snow/60">{t.events} event</span>
                    </span>
                    <span className="flex flex-col items-end gap-0.5 flex-none">
                      <span className="font-semibold">{formatRupiah(t.income)}</span>
                      <span className="text-xs text-snow/60">laba {formatRupiah(t.net)}</span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <RecapEventTable month={month} events={events} recap={recap} />
        </>
      )}
    </div>
  );
}

function changeText(pct: number, prevMonth: string) {
  if (pct === 0) return `sama dengan ${prevMonth}`;
  return `${pct > 0 ? "naik" : "turun"} ${Math.abs(pct)}% dari ${prevMonth}`;
}

function MonthNav({ month, current }: { month: string; current: string }) {
  const arrow = "btn min-h-11 w-11 px-0 no-underline text-lg";
  return (
    <nav aria-label="Pilih bulan" className="flex items-center gap-2">
      <Link href={recapHref(shiftMonth(month, -1))} aria-label="Bulan sebelumnya" className={arrow}>‹</Link>
      <MonthSelect month={month} current={current} />
      <Link href={recapHref(shiftMonth(month, 1))} aria-label="Bulan berikutnya" className={arrow}>›</Link>
      {month !== current && (
        <Link href={recapHref()} className="text-sm text-snow/70 hover:text-volt ml-2">Bulan ini</Link>
      )}
    </nav>
  );
}
