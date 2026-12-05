"use client";

import { useState } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { Modal } from "@/components/ui/Modal";
import { CheckboxField, Field, inputClass } from "@/components/ui/Field";
import { updateCompetition } from "@/app/admin/events/actions";
import { courtLabel, formatRupiah } from "@/lib/format";
import { OVERLAY_THEMES } from "@/lib/overlayThemes";
import { courtPricing, courtRentalCost, dayOfWeekFromDateStr } from "@/lib/venuePricing";
import type { CompEvent, Court, Venue, CourtHourRate } from "@/lib/database.types";

/** Edit name, date/time, venue + courts, and visibility of an event. */
export function EditEventModal({
  event,
  venues,
  courts,
  hourRates,
  onClose,
}: {
  event: CompEvent;
  venues: Venue[];
  courts: Court[];
  hourRates: CourtHourRate[];
  onClose: () => void;
}) {
  const [venueId, setVenueId] = useState(event.venue_id ?? "");
  const [eventDate, setEventDate] = useState(event.event_date ?? "");
  const [startTime, setStartTime] = useState(event.start_time?.slice(0, 5) ?? "");
  const [durationHours, setDurationHours] = useState(String(event.duration_hours || 2));
  // React resets a form once its action returns, errors included; on an error the form is remounted
  // (`formKey`) from what was typed (`draft`), so nothing is lost and the venue select can't go blank.
  const [draft, setDraft] = useState<Draft>({
    title: event.title,
    price_amount: event.price_amount ? String(event.price_amount) : "",
    court_ids: event.court_ids,
    stream_urls: event.court_stream_urls ?? {},
    published: event.published,
    overlay_theme: event.overlay_theme ?? "",
  });
  const [formKey, setFormKey] = useState(0);
  const venueCourts = courts.filter((c) => c.venue_id === venueId);
  // the court checkboxes below are uncontrolled, so this estimate uses the event's saved courts
  // (or every court of the venue, once the venue itself has just been changed) as an approximation
  const estimateCourts = venueCourts.filter((c) => event.court_ids.includes(c.id));
  const estimate = eventDate && startTime && (estimateCourts.length || venueCourts.length)
    ? courtRentalCost({
        courts: (estimateCourts.length ? estimateCourts : venueCourts).map((c) => courtPricing(c, hourRates)),
        dayOfWeek: dayOfWeekFromDateStr(eventDate),
        startTime,
        durationHours: Number(durationHours) || 0,
      })
    : null;
  return (
    <Modal title="Edit event" onClose={onClose} width={520}>
      <ActionForm
        key={formKey}
        action={async (state, fd) => {
          const res = await updateCompetition(state, fd);
          if (!res?.error) onClose();
          else {
            setDraft(readDraft(fd));
            setFormKey((k) => k + 1);
          }
          return res;
        }}
        successText="Event diperbarui"
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="event_id" value={event.id} />
        {/* present-but-empty, so clearing every court / unpublishing is saved too */}
        <input type="hidden" name="court_ids" value="" />
        <input type="hidden" name="published" value="" />
        <Field label="Nama event">
          <input name="title" defaultValue={draft.title} required className="field" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tanggal">
            <input type="date" name="event_date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="field scheme-dark" />
          </Field>
          <Field label="Jam">
            <input type="time" name="start_time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="field scheme-dark" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Durasi (jam)">
            <input type="number" min={0.5} step={0.5} name="duration_hours" value={durationHours} onChange={(e) => setDurationHours(e.target.value)} className={inputClass} />
          </Field>
          <Field label={`Harga pendaftaran per ${event.type === "mabar" ? "pemain" : "tim"} (Rp)`}>
            <input type="number" min={0} step={1000} name="price_amount" defaultValue={draft.price_amount} placeholder="50000" className={inputClass} />
          </Field>
        </div>
        {estimate !== null && (
          <div className="rounded-xl bg-snow/6 px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-sm text-snow/75">Estimasi modal sewa lapangan</span>
            <span className="font-display font-bold text-lg">{formatRupiah(estimate)}</span>
          </div>
        )}
        <Field label="Venue">
          <select name="venue_id" value={venueId} onChange={(e) => setVenueId(e.target.value)} className="field">
            <option value="">— pilih venue —</option>
            {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </Field>
        {venueCourts.length > 0 && (
          <div>
            <div className="label">Court dipakai</div>
            <div className="flex gap-2 flex-wrap">
              {venueCourts.map((c) => (
                <label key={c.id} className="flex items-center gap-2 rounded-full bg-snow/8 px-3.5 py-2 text-sm font-semibold cursor-pointer has-[:checked]:bg-volt has-[:checked]:text-indigo">
                  <input type="checkbox" name="court_ids" value={c.id} defaultChecked={draft.court_ids.includes(c.id)} className="sr-only" />
                  {courtLabel(c.name)}
                </label>
              ))}
            </div>
          </div>
        )}
        {venueCourts.length > 0 && (
          <div className="flex flex-col gap-2.5">
            <div className="label">Link YouTube per court</div>
            {venueCourts.map((c) => (
              <Field key={c.id} label={courtLabel(c.name)}>
                <input
                  name={`stream_url:${c.id}`}
                  defaultValue={draft.stream_urls[c.id] ?? ""}
                  placeholder="https://youtube.com/watch?v=..."
                  className="field"
                />
              </Field>
            ))}
          </div>
        )}
        <Field label="Tema overlay OBS">
          <select name="overlay_theme" defaultValue={draft.overlay_theme} className="field">
            <option value="">Basecamp (default)</option>
            {Object.values(OVERLAY_THEMES).map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </Field>
        <CheckboxField name="published" defaultChecked={draft.published}>Tampilkan di halaman Jadwal publik</CheckboxField>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn">Batal</button>
          <button type="submit" className="btn btn-coral text-ink">Simpan</button>
        </div>
      </ActionForm>
    </Modal>
  );
}

type Draft = {
  title: string;
  price_amount: string;
  court_ids: string[];
  /** court id -> YouTube link */
  stream_urls: Record<string, string>;
  published: boolean;
  overlay_theme: string;
};

/** The typed values of a submitted form (the hidden empty court/published inputs are skipped). */
function readDraft(fd: FormData): Draft {
  const stream_urls: Record<string, string> = {};
  for (const [key, value] of fd) {
    if (key.startsWith("stream_url:")) stream_urls[key.slice("stream_url:".length)] = String(value);
  }
  return {
    title: String(fd.get("title") ?? ""),
    price_amount: String(fd.get("price_amount") ?? ""),
    court_ids: fd.getAll("court_ids").map(String).filter(Boolean),
    stream_urls,
    published: fd.getAll("published").includes("on"),
    overlay_theme: String(fd.get("overlay_theme") ?? ""),
  };
}
