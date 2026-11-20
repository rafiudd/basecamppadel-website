"use client";

import { CheckboxField, Field, inputClass } from "@/components/ui/Field";
import { prepStatus, type CoachOption, type EventPrep, type PrepContext } from "@/lib/eventPrep";
import { PrepCard } from "./PrepCard";
import { CoachFeeRow, VenuePaymentRow } from "./PrepMoneyRows";
import { PrepItemsCard } from "./PrepItemsCard";

/**
 * Persiapan editor (venue, coach, equipment), fully controlled: it has no named inputs and no form of
 * its own, so it can sit inside the create wizard's form or next to the Persiapan tab's save form.
 */
export function PrepFields({
  value,
  onChange,
  coaches,
  picOptions,
  context,
  coachExtra,
}: {
  value: EventPrep;
  onChange: (next: EventPrep) => void;
  coaches: CoachOption[];
  /** Team names for the equipment PIC dropdown (admins, score keepers, coaches) */
  picOptions: string[];
  /** What the event's details say (venue summary, hours, rental): see prepContext */
  context: PrepContext;
  /** Rendered under the coach fields (the Persiapan tab puts the WhatsApp button here) */
  coachExtra?: React.ReactNode;
}) {
  const status = prepStatus(value);
  const allReady = status.readyCount === status.total;
  const set = (patch: Partial<EventPrep>) => onChange({ ...value, ...patch });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 text-caption text-snow/70">Event tetap bisa dibuat walau belum lengkap. Yang belum siap tampil di kalender.</p>
          <span className="flex-none font-display font-bold text-xl">
            <span className={allReady ? "text-win-soft" : "text-volt"}>{status.readyCount}</span>
            <span className="text-snow/60"> / {status.total} siap</span>
          </span>
        </div>
        <div className="h-2 rounded-full bg-snow/10" aria-hidden="true">
          <div className={`h-2 rounded-full ${allReady ? "bg-win" : "bg-volt"}`} style={{ width: `${(status.readyCount / status.total) * 100}%` }} />
        </div>
      </div>

      {/* header / body / money rows shared by both cards (subgrid), so the money dividers line up */}
      <div className="grid grid-cols-1 md:grid-cols-2 md:grid-rows-[auto_1fr_auto] gap-4">
        <PrepCard
          title="Venue"
          ready={status.ready.venue}
          badge={value.venue_booked ? "Sudah booked" : "Belum booked"}
          aligned
          footer={<VenuePaymentRow dp={value.venue_dp_amount} total={context.rentalCost} venueHref={context.venueHref} onDp={(n) => set({ venue_dp_amount: n })} />}
        >
          <div className="flex flex-col gap-2.5">
            <p className={`m-0 text-sm ${context.venueSummary ? "font-semibold" : "text-snow/60"}`}>{context.venueSummary ?? "Venue belum dipilih di Detail & poin."}</p>
            <div className="flex gap-1 p-1 rounded-tile bg-snow/6 w-fit" role="group" aria-label="Status booking venue">
              {([true, false] as const).map((booked) => (
                <button
                  key={String(booked)}
                  type="button"
                  aria-pressed={value.venue_booked === booked}
                  onClick={() => set({ venue_booked: booked })}
                  className={`border-none rounded-lg min-h-10 px-4 text-sm font-semibold ${value.venue_booked === booked ? "bg-volt text-ink" : "bg-transparent text-snow/80"}`}
                >
                  {booked ? "Sudah booked" : "Belum booked"}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="No. booking">
              <input value={value.venue_booking_no} onChange={(e) => set({ venue_booking_no: e.target.value })} placeholder="PH-1811-07" maxLength={60} className={inputClass} />
            </Field>
            <Field label="Atas nama">
              <input value={value.venue_booking_name} onChange={(e) => set({ venue_booking_name: e.target.value })} placeholder="Rayhan" maxLength={80} className={inputClass} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-x-2">
            <CheckboxField checked={value.venue_remind_payment} onChange={(e) => set({ venue_remind_payment: e.target.checked })}>
              Ingatkan pelunasan H-1
            </CheckboxField>
            {/* only stored for now: the reminder job comes with the H-1/H-2 ticket */}
            <span className="text-caption text-snow/50">(pengingat WA menyusul)</span>
          </div>
        </PrepCard>

        <PrepCard
          title="Coach"
          ready={status.ready.coach}
          badge={!value.coach_needed ? "Tidak perlu" : !value.coach_id ? "Belum dipilih" : value.coach_confirmed_at ? "Sudah konfirmasi" : "Belum konfirmasi"}
          aligned
          footer={value.coach_needed && value.coach_id ? <CoachFeeRow value={value} eventHours={context.eventHours} onHours={(h) => set({ coach_hours: h })} /> : null}
        >
          <CheckboxField checked={value.coach_needed} onChange={(e) => set({ coach_needed: e.target.checked })}>
            Event ini pakai coach
          </CheckboxField>
          {value.coach_needed && (
            <>
              <Field label="Coach">
                <select
                  value={value.coach_id ?? ""}
                  onChange={(e) => {
                    const id = e.target.value || null;
                    // preview with the coach's current rate; the server stores the rate itself on save
                    set({ coach_id: id, coach_confirmed_at: null, coach_rate: coaches.find((c) => c.id === id)?.ratePerHour ?? 0 });
                  }}
                  className={inputClass}
                >
                  <option value="">— pilih coach —</option>
                  {coaches.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}{c.hasWhatsapp ? "" : " (tanpa WA)"}</option>
                  ))}
                </select>
              </Field>
              {(value.coach_id || coachExtra) && (
                <div className="flex flex-col gap-2">
                  {value.coach_id && (
                    <CheckboxField
                      checked={!!value.coach_confirmed_at}
                      onChange={(e) => set({ coach_confirmed_at: e.target.checked ? value.coach_confirmed_at ?? new Date().toISOString() : null })}
                    >
                      Coach sudah konfirmasi
                    </CheckboxField>
                  )}
                  {coachExtra}
                </div>
              )}
            </>
          )}
        </PrepCard>
      </div>

      <PrepItemsCard items={value.items} ready={status.ready.items} picOptions={picOptions} onChange={(items) => set({ items })} />
    </div>
  );
}
