"use client";

import { useState } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { Modal } from "@/components/ui/Modal";
import { Field, inputClass } from "@/components/ui/Field";
import { duplicateEvent } from "@/app/admin/events/duplicate-actions";
import { defaultDuplicateDate, type DuplicateInfo } from "@/lib/eventDuplicate";
import { addHoursHHMM, courtLabel, eventDurationHours, formatSessionDay, parseDateParts } from "@/lib/format";
import type { CompEvent, Court, Venue } from "@/lib/database.types";

/** "Duplikat event": every detail pre-filled from this event, one week later; pick what else comes along. */
export function DuplicateEventModal({
  event,
  venues,
  courts,
  info,
  onClose,
}: {
  event: CompEvent;
  venues: Venue[];
  courts: Court[];
  info: DuplicateInfo;
  onClose: () => void;
}) {
  const isMabar = event.type === "mabar";
  const startDefault = event.start_time?.slice(0, 5) ?? "";
  // React resets a form once its action returns, errors included; on an error the form is remounted
  // (`formKey`) from what was typed (`draft`), so nothing is lost and the venue select can't go blank.
  const [draft, setDraft] = useState<Draft>({
    title: event.title,
    start_time: startDefault,
    end_time: startDefault ? addHoursHHMM(startDefault, eventDurationHours(event)) : "",
    price_amount: event.price_amount ? String(event.price_amount) : "",
    quota: event.quota ? String(event.quota) : "",
    description: event.description,
    copy: { copy_coach: true, copy_items: true, copy_expenses: true, copy_participants: false },
  });
  const [formKey, setFormKey] = useState(0);
  const [venueId, setVenueId] = useState(event.venue_id ?? "");
  const [courtIds, setCourtIds] = useState(event.court_ids);
  const [eventDate, setEventDate] = useState(defaultDuplicateDate(event.event_date));
  const venueCourts = courts.filter((c) => c.venue_id === venueId);
  const sourceLine = [event.title, event.event_date && formatSessionDay(event.event_date), venues.find((v) => v.id === event.venue_id)?.name]
    .filter(Boolean)
    .join(" · ");

  return (
    <Modal title="Duplikat event" onClose={onClose} width={880}>
      <p className="m-0 -mt-2 text-sm text-snow/70">Dari: {sourceLine}. Semua isian disalin, tinggal ubah yang perlu.</p>
      <ActionForm
        key={formKey}
        action={async (state, fd) => {
          const res = await duplicateEvent(state, fd);
          if (res?.error) {
            setDraft(readDraft(fd));
            setFormKey((k) => k + 1);
          }
          return res;
        }}
        successText="Event diduplikat"
        className="flex flex-col gap-5"
      >
        <input type="hidden" name="source_id" value={event.id} />
        {/* present-but-empty, so a copy with no court ticked is saved that way */}
        <input type="hidden" name="court_ids" value="" />
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-5">
          <section className="flex flex-col gap-3.5">
            <SectionTitle>Data event</SectionTitle>
            <Field label="Judul event">
              <input name="title" defaultValue={draft.title} required className={inputClass} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Venue">
                <select
                  name="venue_id"
                  value={venueId}
                  onChange={(e) => {
                    setVenueId(e.target.value);
                    setCourtIds(e.target.value === event.venue_id ? event.court_ids : []);
                  }}
                  className={inputClass}
                >
                  <option value="">— pilih venue —</option>
                  {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </Field>
              <Field label="Tanggal">
                <input type="date" name="event_date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={inputClass} />
              </Field>
            </div>
            {venueCourts.length > 0 && (
              <div>
                <div className="label">Court dipakai</div>
                <div className="flex gap-2 flex-wrap">
                  {venueCourts.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 rounded-full bg-snow/8 px-3.5 py-2 text-sm font-semibold cursor-pointer has-[:checked]:bg-volt has-[:checked]:text-indigo">
                      <input
                        type="checkbox"
                        name="court_ids"
                        value={c.id}
                        checked={courtIds.includes(c.id)}
                        onChange={(e) => setCourtIds((ids) => (e.target.checked ? [...ids, c.id] : ids.filter((id) => id !== c.id)))}
                        className="sr-only"
                      />
                      {courtLabel(c.name)}
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className={`grid gap-3 items-end ${isMabar ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
              <Field label="Jam mulai">
                <input type="time" name="start_time" defaultValue={draft.start_time} className={inputClass} />
              </Field>
              <Field label="Jam selesai">
                <input type="time" name="end_time" defaultValue={draft.end_time} className={inputClass} />
              </Field>
              <Field label={`Harga per ${isMabar ? "pemain" : "tim"}`}>
                <input type="number" min={0} step={1000} name="price_amount" defaultValue={draft.price_amount} placeholder="90000" className={inputClass} />
              </Field>
              {isMabar && (
                <Field label="Kuota">
                  <input type="number" min={4} name="quota" defaultValue={draft.quota} placeholder="Bebas" className={inputClass} />
                </Field>
              )}
            </div>
            <Field label="Deskripsi">
              <textarea name="description" defaultValue={draft.description} rows={4} className={`${inputClass} resize-y`} />
            </Field>
          </section>

          <section className="flex flex-col gap-2.5">
            <SectionTitle>Ikut disalin</SectionTitle>
            <CopyOption checked disabled title="Format & preset poin" detail={[info.formatLabel, info.presetName].filter(Boolean).join(" · ")} />
            {info.coachName && <CopyOption name="copy_coach" defaultChecked={draft.copy.copy_coach} title="Coach" detail={`${info.coachName} · perlu konfirmasi ulang`} />}
            {info.itemCount > 0 && <CopyOption name="copy_items" defaultChecked={draft.copy.copy_items} title="Checklist alat pendukung" detail={`${info.itemCount} alat + PIC, status direset`} />}
            {info.expenseLabels.length > 0 && (
              <CopyOption name="copy_expenses" defaultChecked={draft.copy.copy_expenses} title="Pengeluaran rutin" detail={info.expenseLabels.join(", ")} />
            )}
            {info.participantCount > 0 && (
              <CopyOption
                name="copy_participants"
                defaultChecked={draft.copy.copy_participants}
                title="Peserta"
                detail={`${info.participantCount} ${isMabar ? "pemain" : "tim"} · biasanya daftar ulang lewat Reclub`}
              />
            )}
            <ul className="m-0 mt-1 pl-4 flex flex-col gap-1 text-xs text-snow/60">
              <li>Sewa lapangan dan fee coach dihitung ulang dari tarif venue dan coach.</li>
              <li>Status venue event baru direset ke &ldquo;Belum booked&rdquo;.</li>
              <li>Event baru belum tampil di Jadwal publik sampai kamu aktifkan.</li>
            </ul>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-snow/10">
          <p className="m-0 text-sm text-snow/70">
            Event baru: <b className="text-snow">{eventDate ? parseDateParts(eventDate).dateFormatted : "tanggal belum diisi"}</b>
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn">Batal</button>
            <button type="submit" className="btn btn-coral text-ink">Duplikat event</button>
          </div>
        </div>
      </ActionForm>
    </Modal>
  );
}

type Draft = {
  title: string;
  start_time: string;
  end_time: string;
  price_amount: string;
  quota: string;
  description: string;
  copy: Record<"copy_coach" | "copy_items" | "copy_expenses" | "copy_participants", boolean>;
};

/** The typed values of a submitted form (an unticked or hidden copy option posts nothing). */
function readDraft(fd: FormData): Draft {
  const text = (k: string) => String(fd.get(k) ?? "");
  return {
    title: text("title"),
    start_time: text("start_time"),
    end_time: text("end_time"),
    price_amount: text("price_amount"),
    quota: text("quota"),
    description: text("description"),
    copy: {
      copy_coach: fd.has("copy_coach"),
      copy_items: fd.has("copy_items"),
      copy_expenses: fd.has("copy_expenses"),
      copy_participants: fd.has("copy_participants"),
    },
  };
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <p className="m-0 text-xs tracking-caps uppercase text-snow/65">{children}</p>;
}

function CopyOption({ title, detail, ...input }: React.InputHTMLAttributes<HTMLInputElement> & { title: string; detail: string }) {
  return (
    <label className={`flex items-start gap-3 rounded-xl bg-snow/6 px-3.5 py-3 ${input.disabled ? "" : "cursor-pointer"}`}>
      <input type="checkbox" className="w-4.5 h-4.5 mt-0.5 accent-volt flex-none" {...input} />
      <span className="flex flex-col gap-0.5 min-w-0">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-snow/60">{detail}</span>
      </span>
    </label>
  );
}
