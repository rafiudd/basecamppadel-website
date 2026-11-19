"use client";

import Link from "next/link";
import { inputClass, labelClass } from "@/components/ui/Field";
import { formatRupiah } from "@/lib/format";
import { coachFee, type EventPrep } from "@/lib/eventPrep";

/**
 * Money rows of the Persiapan cards, each read left to right as a sum ("DP dari Total = Sisa",
 * "Fee per jam × Jam = Total fee"). One input per row; the other values are plain text so they don't
 * look editable, and the operators sit on the value line.
 */

/** A value shown at input height, not editable */
const READOUT = "min-h-11 flex items-center text-input font-semibold whitespace-nowrap";
/** "×", "dari", "=" between the values */
const OPERATOR = "min-h-11 flex items-center text-input text-snow/55";
/** Unit inside an input ("Rp" in front, "jam" behind) */
const UNIT = "pointer-events-none absolute top-1/2 -translate-y-1/2 text-input text-snow/55";

function Total({ label, children, muted }: { label: string; children: React.ReactNode; muted?: boolean }) {
  return (
    <div className="text-right">
      <span className={labelClass}>{label}</span>
      <div className={`${READOUT} justify-end font-display font-bold text-lg ${muted ? "text-snow/45" : ""}`}>{children}</div>
    </div>
  );
}

/** "DP dibayar dari Total biaya = Sisa": DP typed with thousand dots, total from the court prices. */
export function VenuePaymentRow({ dp, total, venueHref, onDp }: { dp: number; total: number | null; venueHref: string | null; onDp: (n: number) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-[8.5rem_auto_auto_1fr_auto_auto] gap-x-2.5 items-end">
        <label className="block">
          <span className={labelClass}>DP dibayar</span>
          <span className="relative block">
            <span aria-hidden="true" className={`${UNIT} left-3`}>Rp</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={dp > 0 ? dp.toLocaleString("id-ID") : ""}
              onChange={(e) => onDp(Number(e.target.value.replace(/\D/g, "").slice(0, 12)) || 0)}
              placeholder="0"
              className={`${inputClass} pl-10`}
            />
          </span>
        </label>
        <span aria-hidden="true" className={OPERATOR}>dari</span>
        <div>
          <span className={labelClass}>Total biaya</span>
          <div className={`${READOUT} ${total ? "" : "text-snow/45"}`}>{total === null ? "—" : formatRupiah(total)}</div>
        </div>
        <span />
        <span aria-hidden="true" className={OPERATOR}>=</span>
        <Total label="Sisa" muted={!total}>{total ? formatRupiah(Math.max(0, total - dp)) : "—"}</Total>
      </div>
      {total === null && <p className="m-0 text-caption text-snow/60">Total biaya muncul setelah venue, court, dan jam diisi.</p>}
      {total === 0 && (
        <p className="m-0 text-caption text-coral-pale">
          Harga court venue ini belum diatur.
          {venueHref && (
            <>
              {" "}
              <Link href={venueHref} className="text-volt">Atur di menu Venue</Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}

/** "Fee per jam × Jam = Total fee": rate from the coach, whole hours typed (empty = event duration). */
export function CoachFeeRow({ value, eventHours, onHours }: { value: EventPrep; eventHours: number; onHours: (h: number) => void }) {
  if (!value.coach_rate) {
    return (
      <p className="m-0 text-caption text-coral-pale">
        Fee per jam coach ini belum diisi. <Link href="/admin/users/coach" className="text-volt">Atur di menu Coach</Link>
      </p>
    );
  }
  return (
    <div className="grid grid-cols-[auto_auto_6.5rem_1fr_auto_auto] gap-x-2.5 items-end">
      <div>
        <span className={labelClass}>Fee per jam</span>
        <div className={READOUT}>{formatRupiah(value.coach_rate)}</div>
      </div>
      <span aria-hidden="true" className={OPERATOR}>×</span>
      <label className="block">
        <span className={labelClass}>Jam</span>
        <span className="relative block">
          <input
            type="number"
            min={1}
            max={24}
            step={1}
            value={value.coach_hours || ""}
            onChange={(e) => onHours(Math.min(24, Math.max(0, Math.round(Number(e.target.value) || 0))))}
            placeholder={String(Math.round(eventHours) || 1)}
            className={`${inputClass} pr-11`}
          />
          <span aria-hidden="true" className={`${UNIT} right-3`}>jam</span>
        </span>
      </label>
      <span />
      <span aria-hidden="true" className={OPERATOR}>=</span>
      <Total label="Total fee">{formatRupiah(coachFee(value, eventHours).total)}</Total>
    </div>
  );
}
