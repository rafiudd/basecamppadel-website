"use client";

import { useState } from "react";
import { courtLabel, formatRupiah, rupiahPerHour } from "@/lib/format";
import { scheduleRental } from "@/lib/classFinance";
import { courtPriceRange, type CourtPricing } from "@/lib/venuePricing";
import { addDays, addMinutesHHMM, sessionDatesLabel, sessionHours, timeRangeLabel } from "@/lib/classSchedule";

/** A court of the venue picker, with its hourly pricing (base price + per-hour rates). */
export type ScheduleCourt = { id: string; venue_id: string | null; name: string; pricing: CourtPricing };

/** "Rp200.000/jam", "Rp150.000–250.000/jam" (rate depends on day/hour) or "harga belum diisi". */
function priceLabel(p: CourtPricing): string {
  const r = courtPriceRange(p);
  if (!r) return "harga belum diisi";
  return r.min === r.max ? rupiahPerHour(r.min) : `${formatRupiah(r.min)}–${rupiahPerHour(r.max).replace(/^Rp\s?/, "")}`;
}

const FIELD = "bg-snow/10 border-0 rounded-lg px-3 py-2 text-xs text-snow outline-none scheme-dark w-full box-border";
const CAPTION = "text-xs text-snow/70";

/**
 * "Tambah jadwal" fields: one date per session (picking the first fills the rest a week apart),
 * start/end time (end follows the class duration until edited), venue and its courts with their
 * hourly price and the rental estimate (same formula as the class Keuangan). Posts
 * `session_dates`, `start_time`, `end_time`, `venue_id`, `court_ids`.
 */
export function ScheduleFields({
  sessions,
  durationMinutes,
  venues,
  courts,
}: {
  sessions: number;
  durationMinutes: number;
  venues: { id: string; name: string }[];
  courts: ScheduleCourt[];
}) {
  const count = Math.max(1, sessions || 1);
  const [dates, setDates] = useState<string[]>(() => Array(count).fill(""));
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [endTouched, setEndTouched] = useState(false);
  const [venueId, setVenueId] = useState(venues[0]?.id ?? "");
  const [courtIds, setCourtIds] = useState<string[]>([]);
  const venueCourts = courts.filter((c) => c.venue_id === venueId);

  const setDate = (i: number, value: string) =>
    setDates((ds) => {
      const next = [...ds];
      next[i] = value;
      // first date picked on an empty schedule: suggest the same weekday every week
      if (i === 0 && value && ds.slice(1).every((d) => !d)) for (let k = 1; k < count; k++) next[k] = addDays(value, 7 * k);
      return next;
    });

  const filled = dates.filter(Boolean);
  const picked = venueCourts.filter((c) => courtIds.includes(c.id));
  const hours = start && end ? sessionHours(start, end) : 0;
  const slotKnown = filled.length > 0 && hours > 0;
  /** Each venue court's rental over all the picked dates at the picked time (0 = no price for that slot). */
  const slotCost = new Map(
    slotKnown ? venueCourts.map((c) => [c.id, scheduleRental({ sessionDates: filled, startTime: start, endTime: end, courts: [c.pricing] })]) : [],
  );
  const rental = picked.length && slotKnown ? picked.reduce((sum, c) => sum + (slotCost.get(c.id) ?? 0), 0) : null;
  const unpriced = picked.filter((c) => (slotKnown ? !slotCost.get(c.id) : !courtPriceRange(c.pricing)));
  /** The chip's price: per hour at the picked slot once dates and time are set, else the court's price range. */
  const chipPrice = (c: ScheduleCourt) => {
    if (!slotKnown) return priceLabel(c.pricing);
    const perHour = (slotCost.get(c.id) ?? 0) / (filled.length * hours);
    return perHour ? rupiahPerHour(Math.round(perHour)) : "belum ada harga di jam ini";
  };
  const preview = [filled.length ? sessionDatesLabel(filled) : null, start && end ? timeRangeLabel(start, end) : null].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className={CAPTION}>Tanggal sesi ({count} sesi)</span>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {dates.map((d, i) => (
            <label key={i} className="flex flex-col gap-1">
              <span className="text-[10px] text-snow/50">Sesi {i + 1}</span>
              <input type="date" name="session_dates" value={d} onChange={(e) => setDate(i, e.target.value)} required className={FIELD} />
            </label>
          ))}
        </div>
        {count > 1 && <span className="text-[10px] text-snow/50">Isi sesi 1, sesi berikutnya otomatis seminggu sekali. Bisa diubah.</span>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className={CAPTION}>Jam mulai</span>
          <input
            type="time"
            name="start_time"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              if (!endTouched && e.target.value) setEnd(addMinutesHHMM(e.target.value, durationMinutes || 90));
            }}
            required
            className={FIELD}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={CAPTION}>Jam selesai</span>
          <input
            type="time"
            name="end_time"
            value={end}
            onChange={(e) => {
              setEnd(e.target.value);
              setEndTouched(true);
            }}
            required
            className={FIELD}
          />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className={CAPTION}>Venue</span>
        <select
          name="venue_id"
          value={venueId}
          onChange={(e) => {
            setVenueId(e.target.value);
            setCourtIds([]);
          }}
          className={FIELD}
        >
          {venues.map((v) => (
            <option key={v.id} value={v.id} className="bg-[#17151F]">{v.name}</option>
          ))}
        </select>
      </label>

      {venueCourts.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className={CAPTION}>Court dipakai</span>
          <div className="flex gap-2 flex-wrap">
            {venueCourts.map((c) => (
              <label key={c.id} className="flex items-center rounded-full bg-snow/8 px-3 py-1.5 text-xs font-semibold cursor-pointer has-[:checked]:bg-volt has-[:checked]:text-indigo">
                <input
                  type="checkbox"
                  name="court_ids"
                  value={c.id}
                  checked={courtIds.includes(c.id)}
                  onChange={(e) => setCourtIds((ids) => (e.target.checked ? [...ids, c.id] : ids.filter((id) => id !== c.id)))}
                  className="sr-only"
                />
                {courtLabel(c.name)}
                <span className="ml-1.5 font-normal opacity-75">
                  {chipPrice(c)}
                </span>
              </label>
            ))}
          </div>
          {rental !== null ? (
            <span className="text-xs text-snow/80">
              Estimasi sewa lapangan: <b className="text-snow">{formatRupiah(rental)}</b>
              <span className="text-snow/55"> · {picked.length} court × {filled.length} sesi × {Math.round(hours * 100) / 100} jam</span>
            </span>
          ) : (
            <span className="text-[10px] text-snow/50">Pilih court untuk menghitung sewa lapangan di Keuangan.</span>
          )}
          {unpriced.length > 0 && (
            <span className="text-[10px] text-coral-soft">
              {unpriced.map((c) => courtLabel(c.name)).join(", ")} belum punya harga{slotKnown ? " di hari/jam ini" : ""}. Atur di menu Venue supaya sewa lapangan terhitung.
            </span>
          )}
        </div>
      )}

      {preview && <p className="m-0 text-xs text-snow/70">Tampil sebagai: <b className="text-snow">{preview}</b></p>}
    </div>
  );
}
