import { ActionForm } from "@/components/admin/ActionForm";
import { expenseHint, FINANCE_CARD, FinanceLines, FinanceStat, NetStat } from "@/components/admin/finance/FinanceParts";
import { Badge } from "@/components/ui/Badge";
import { formatRupiah, formatSessionDay } from "@/lib/format";
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, paymentReminderWaLink, type EventFinance, type PayerRow } from "@/lib/eventFinance";
import { addEventTransaction, cancelPayment, deleteEventTransaction, markPayerPaid } from "@/app/admin/events/finance-actions";
import type { CompEvent } from "@/lib/database.types";

/** Pemain · Harga · Status · Tanggal · Metode · Aksi — the paid date sits with the status, the method
 *  picker right before the buttons that use it. */
const PAY_GRID = "grid grid-cols-2 md:grid-cols-[minmax(7rem,1.4fr)_6rem_6.5rem_4.5rem_minmax(8.5rem,1fr)_19rem] items-center gap-x-3 gap-y-2";

/** Keuangan tab: totals, who has paid, and the expense/income lines (data from loadEventFinance). */
export function KeuanganTab({ event, finance }: { event: CompEvent; finance: EventFinance }) {
  const { summary } = finance;
  const price = event.price_amount || 0;
  const unit = event.type === "mabar" ? "pemain" : "tim";
  const lineProps = { hidden: { event_id: event.id }, addAction: addEventTransaction, deleteAction: deleteEventTransaction };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <FinanceStat label="Potensi pemasukan" value={summary.income} sub={`${finance.payers.length} ${unit} × ${formatRupiah(price)}`} />
        <FinanceStat label="Sudah diterima" value={summary.received} sub={price > 0 ? `${summary.paidCount} dari ${finance.payers.length} lunas` : "Event gratis"} />
        <FinanceStat label="Pengeluaran" value={summary.expense} sub={expenseHint(finance.autoExpenses, finance.expenses)} />
        <NetStat net={summary.net} marginPct={summary.marginPct} />
      </div>

      {/* payments left, expense/income lines on the right; the right column drops below when the table needs the width */}
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex-[999_1_52rem] min-w-0">
          <Payments event={event} finance={finance} />
        </div>
        <div className="flex-[1_1_21rem] min-w-0 flex flex-col gap-5">
          <FinanceLines title="Pengeluaran" type="expense" autoLines={finance.autoExpenses} items={finance.expenses} {...lineProps} />
          <FinanceLines title="Pemasukan lain" type="income" autoLines={[finance.autoIncome]} items={finance.income} {...lineProps} />
        </div>
      </div>
    </div>
  );
}

function Payments({ event, finance }: { event: CompEvent; finance: EventFinance }) {
  const { summary, payers } = finance;
  const price = event.price_amount || 0;
  const reminder = {
    title: event.title,
    day: event.event_date ? formatSessionDay(event.event_date) : null,
    time: event.start_time?.slice(0, 5) ?? null,
    amount: formatRupiah(price),
  };

  return (
    <div className={FINANCE_CARD}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <div className="font-display font-bold text-lg">Pembayaran peserta</div>
          <p className="m-0 text-sm text-snow/65">
            {event.type === "mabar" ? "Peserta dari Reclub dan web." : "Satu pembayaran per tim."} Tandai lunas saat uang masuk.
          </p>
        </div>
        {price > 0 && payers.length > 0 &&
          (summary.unpaidCount > 0 ? (
            <Badge tone="coral">{summary.unpaidCount} belum bayar · {formatRupiah(summary.unpaidAmount)}</Badge>
          ) : (
            <Badge tone="win">Lunas semua</Badge>
          ))}
      </div>

      {price <= 0 ? (
        <p className="m-0 py-3 text-sm text-snow/65">Event ini gratis, tidak ada pembayaran peserta. Isi harga lewat Edit event.</p>
      ) : payers.length === 0 ? (
        <p className="m-0 py-3 text-sm text-snow/65">Belum ada peserta.</p>
      ) : (
        // a narrow screen with the md layout scrolls the table sideways instead of squeezing the columns
        <div className="overflow-x-auto mt-2">
          <div className="flex flex-col md:min-w-[56rem]">
            <div className={`${PAY_GRID} hidden md:grid pb-2 border-b border-snow/10 text-xs tracking-caps uppercase text-snow/55`}>
              <span>{event.type === "mabar" ? "Pemain" : "Tim"}</span>
              <span>Harga</span>
              <span>Status</span>
              <span>Tanggal</span>
              <span>Metode</span>
              <span className="text-right">Aksi</span>
            </div>
            {payers.map((p) => (
              <PaymentRow key={p.key} eventId={event.id} payer={p} price={price} reminder={reminder} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const paidDate = (iso: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }).format(new Date(iso));
const ROW_BOX = "py-3 border-b border-snow/8 last:border-b-0 text-sm";

function PaymentRow({
  eventId,
  payer,
  price,
  reminder,
}: {
  eventId: string;
  payer: PayerRow;
  price: number;
  reminder: { title: string; day: string | null; time: string | null; amount: string };
}) {
  const name = <span className="font-semibold min-w-0 truncate col-span-2 md:col-span-1" title={payer.name}>{payer.name}</span>;

  if (payer.payment) {
    const pm = payer.payment;
    return (
      <div className={`${PAY_GRID} ${ROW_BOX}`}>
        {name}
        <span>{formatRupiah(pm.amount)}</span>
        <span><Badge tone="win">Lunas</Badge></span>
        <span className="text-snow/70">{paidDate(pm.paid_at)}</span>
        <span className="text-snow/80">{PAYMENT_METHOD_LABEL[pm.method] ?? pm.method}</span>
        <ActionForm action={cancelPayment} successText="Pembayaran dibatalkan" className="flex justify-end col-span-2 md:col-span-1">
          <input type="hidden" name="id" value={pm.id} />
          <button type="submit" className="btn min-h-9 px-3.5 text-sm">Batalkan</button>
        </ActionForm>
      </div>
    );
  }

  const waLink = paymentReminderWaLink({ phone: payer.whatsapp, name: payer.name, ...reminder });
  return (
    <ActionForm action={markPayerPaid} successText="Ditandai lunas" className={`${PAY_GRID} ${ROW_BOX}`}>
      <input type="hidden" name="event_id" value={eventId} />
      <input type="hidden" name="name" value={payer.name} />
      <input type="hidden" name="player_id" value={payer.playerId ?? ""} />
      <input type="hidden" name="reclub_user_id" value={payer.reclubUserId ?? ""} />
      <input type="hidden" name="team_id" value={payer.teamId ?? ""} />
      {name}
      <span>{formatRupiah(price)}</span>
      <span><Badge tone="coral">Belum bayar</Badge></span>
      <span className="text-snow/50">—</span>
      <select name="method" required defaultValue="" aria-label={`Metode bayar ${payer.name}`} className="field min-h-9 py-1.5 text-sm">
        <option value="" disabled>Pilih metode</option>
        {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}
      </select>
      <span className="flex justify-end gap-2 col-span-2 md:col-span-1">
        <button type="submit" className="btn btn-volt min-h-9 px-3.5 text-sm whitespace-nowrap">Tandai lunas</button>
        {waLink ? (
          <a href={waLink} target="_blank" rel="noopener noreferrer" className="btn min-h-9 px-3.5 text-sm no-underline whitespace-nowrap">Ingatkan via WA</a>
        ) : (
          <span title="Nomor WhatsApp pemain belum diisi" className="btn min-h-9 px-3.5 text-sm whitespace-nowrap opacity-45 cursor-not-allowed">Ingatkan via WA</span>
        )}
      </span>
    </ActionForm>
  );
}
