"use client";

import { useState, useTransition } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { saveEventPrep, markCoachConfirmationSent } from "@/app/admin/events/prep-actions";
import { coachConfirmWaLink, type CoachOption, type EventPrep, type PrepContext } from "@/lib/eventPrep";
import { formatSessionDay } from "@/lib/format";
import { PrepFields } from "./PrepFields";

const sentAtLabel = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/**
 * Persiapan section of an event page. Edits stay local until "Simpan"; the page passes a `key` built
 * from the stored prep, so a save (or a sent WhatsApp) remounts this with the fresh values.
 */
export function PersiapanTab({
  eventId,
  eventTitle,
  eventDate,
  startTime,
  venueName,
  saved,
  coaches,
  picOptions,
  context,
}: {
  eventId: string;
  eventTitle?: string | null;
  eventDate?: string | null;
  startTime?: string | null;
  venueName?: string | null;
  saved: EventPrep;
  coaches: CoachOption[];
  picOptions: string[];
  context: PrepContext;
}) {
  const [prep, setPrep] = useState(saved);
  const [, startTransition] = useTransition();
  const dirty = JSON.stringify(prep) !== JSON.stringify(saved);
  const coach = coaches.find((c) => c.id === saved.coach_id);
  // the WhatsApp goes to the saved coach, so the button waits until a coach change is saved
  const coachSaved = !!prep.coach_id && prep.coach_id === saved.coach_id;

  const waLink = coach && coach.hasWhatsapp
    ? coachConfirmWaLink({
        phone: coach.whatsapp,
        coachName: coach.name,
        title: eventTitle || "Event Padel",
        day: eventDate ? formatSessionDay(eventDate) : null,
        time: startTime ? startTime.slice(0, 5) : null,
        durationHours: context.eventHours || 2,
        venue: venueName,
      })
    : null;

  return (
    <section className="bg-ink-2 rounded-2xl p-5 md:p-6 flex flex-col gap-5">
      <h2 className="m-0 font-display font-bold text-xl">Persiapan</h2>
      <PrepFields
        value={prep}
        onChange={setPrep}
        coaches={coaches}
        picOptions={picOptions}
        context={context}
        coachExtra={
          prep.coach_id && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {coachSaved && coach && !coach.hasWhatsapp ? (
                <span className="text-caption text-coral-soft">Nomor WA {coach.name} belum diisi di data coach.</span>
              ) : (
                <a
                  href={coachSaved && waLink ? waLink : undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (!coachSaved || !waLink) {
                      e.preventDefault();
                      return;
                    }
                    startTransition(async () => {
                      await markCoachConfirmationSent(eventId);
                    });
                  }}
                  aria-disabled={!coachSaved}
                  className={`btn min-h-11 px-4 whitespace-nowrap inline-flex items-center gap-2 ${
                    !coachSaved ? "opacity-40 pointer-events-none" : ""
                  }`}
                >
                  {saved.coach_sent_at ? "Kirim ulang konfirmasi WA" : "Kirim konfirmasi WA"}
                </a>
              )}
              <span className="text-caption text-snow/65">
                {!coachSaved ? "Simpan dulu untuk mengirim WA ke coach ini." : saved.coach_sent_at ? `Terkirim ${sentAtLabel(saved.coach_sent_at)}` : "Belum dikirim"}
              </span>
            </div>
          )
        }
      />
      <ActionForm action={saveEventPrep} successText="Persiapan disimpan" className="flex flex-wrap items-center justify-end gap-3">
        <input type="hidden" name="event_id" value={eventId} />
        <input type="hidden" name="prep" value={JSON.stringify(prep)} />
        {dirty && <span className="text-caption text-volt">Ada perubahan belum disimpan</span>}
        <button type="submit" disabled={!dirty} className="btn btn-volt min-h-11 px-5 disabled:opacity-40">Simpan persiapan</button>
      </ActionForm>
    </section>
  );
}
