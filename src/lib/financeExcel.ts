import { monthLabel, RECAP_TYPE_LABEL, type MonthRecap, type RecapEvent } from "./financeRecap.ts";

/** Rp amounts as real numbers with a Rupiah format, so Excel can still sum them. */
const RP_FORMAT = '"Rp"#,##0;-"Rp"#,##0';

/** The month's recap as an .xlsx file: summary, then one row per event and a total row. */
export async function generateFinanceRecapExcel(month: string, events: RecapEvent[], recap: MonthRecap): Promise<Uint8Array> {
  const XLSX = await import("xlsx");
  const header = ["Tanggal", "Event", "Venue", "Jenis", "Peserta", "Pemasukan", "Pengeluaran", "Laba", "Belum dibayar", "Pembayaran"];
  const rows: (string | number)[][] = [
    [`REKAP KEUANGAN — BASECAMP PADEL`],
    [monthLabel(month)],
    [],
    ["Pemasukan", recap.income],
    ["Pengeluaran", recap.expense],
    ["Laba bersih", recap.net],
    ["Belum dibayar", recap.unpaidAmount],
    [],
    header,
    ...events.map((e) => [
      e.date,
      e.title,
      e.venue ?? "",
      RECAP_TYPE_LABEL[e.type],
      e.payers,
      e.income,
      e.expense,
      e.net,
      e.unpaidAmount,
      e.unpaidCount > 0 ? `${e.unpaidCount} belum bayar` : "Lunas semua",
    ]),
    ["Total", "", "", "", "", recap.income, recap.expense, recap.net, recap.unpaidAmount, ""],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const headerRow = rows.indexOf(header);
  const moneyCells = [
    ...[3, 4, 5, 6].map((r) => XLSX.utils.encode_cell({ r, c: 1 })),
    ...rows.slice(headerRow + 1).flatMap((_, i) => [5, 6, 7, 8].map((c) => XLSX.utils.encode_cell({ r: headerRow + 1 + i, c }))),
  ];
  for (const ref of moneyCells) if (ws[ref] && typeof ws[ref].v === "number") ws[ref].z = RP_FORMAT;
  ws["!cols"] = [12, 36, 20, 12, 9, 15, 15, 15, 15, 16].map((wch) => ({ wch }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, monthLabel(month));
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as Uint8Array;
}
