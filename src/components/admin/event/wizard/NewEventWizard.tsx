"use client";

import { ActionForm } from "@/components/admin/ActionForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { createCompetition } from "@/app/admin/events/actions";
import type { Court, Venue, CourtHourRate } from "@/lib/database.types";
import type { PlayerSummary } from "@/components/admin/event/types";
import { useEventWizard, type EventWizard, type PresetSummary, type Step } from "./useEventWizard";
import { StepType } from "./StepType";
import { StepFormat } from "./StepFormat";
import { StepPeserta } from "./StepPeserta";
import { StepDetail } from "./StepDetail";
import { StepReclubStart } from "./StepReclubStart";
import { ErrorText } from "./StepFormat";
import { StepSection } from "./parts";
import { PrepFields } from "@/components/admin/event/prep/PrepFields";
import { prepContext, coachConfirmWaLink, type CoachOption } from "@/lib/eventPrep";
import { formatSessionDay } from "@/lib/format";

const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: "Reclub" },
  { n: 2, label: "Tipe" },
  { n: 3, label: "Format" },
  { n: 4, label: "Peserta" },
  { n: 5, label: "Detail & poin" },
  { n: 6, label: "Persiapan" },
];

/**
 * Buat Event: Reclub (opsional) → Tipe → Format → Peserta → Detail & poin → Persiapan.
 * Steps 5–6 share one form (step 5 stays mounted, hidden, on step 6); steps 1–4 post as hidden fields.
 */
export function NewEventWizard({
  players,
  venues,
  courts,
  presets,
  hourRates,
  coaches,
  picOptions,
  reclubClubSlug = "basecamp-padel-vyjn0v",
  initialLeague,
}: {
  players: PlayerSummary[];
  venues: Venue[];
  courts: Court[];
  presets: PresetSummary[];
  hourRates: CourtHourRate[];
  coaches: CoachOption[];
  picOptions: string[];
  reclubClubSlug?: string;
  initialLeague?: import("./useEventWizard").InitialLeagueContext;
}) {
  const w = useEventWizard({ players, venues, courts, presets, initialLeague });
  const back = w.step > 1 && (
    <button type="button" onClick={() => w.back((w.step - 1) as Step)} className="btn min-h-11">← Kembali</button>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={initialLeague?.title ? `Buat Event · ${initialLeague.title}` : "Buat Event"}
        back={{ href: initialLeague?.leagueId ? `/admin/liga/${initialLeague.leagueId}` : "/admin/events", label: initialLeague?.leagueId ? "Liga" : "Event" }}
      />
      <Stepper w={w} />

      {w.step === 1 && <StepReclubStart w={w} clubSlug={reclubClubSlug} />}
      {w.step === 2 && <StepType w={w} />}
      {w.step === 3 && <StepFormat w={w} />}
      {w.step === 4 && <StepPeserta w={w} players={w.players} />}

      {w.step < 5 ? (
        <>
          <StepErrors messages={w.stepErrors} />
          <div className="flex justify-between gap-2">
            {back || <span />}
            <button type="button" onClick={w.next} className="btn btn-volt min-h-11">
              {w.step === 1
                ? w.reclub.preview
                  ? "Lanjut dengan data ini →"
                  : "Lewati, buat manual →"
                : "Lanjut →"}
            </button>
          </div>
        </>
      ) : (
        // Capture runs before the form's own submit: Enter on step 5 moves on instead of creating, and
        // the final submit is blocked while step 5 is incomplete.
        <div
          onSubmitCapture={(e) => {
            if (w.step === 5) {
              e.preventDefault();
              w.next();
            } else if (!w.canSubmit()) e.preventDefault();
          }}
        >
          <ActionForm action={createCompetition} successText="Event dibuat" className="flex flex-col gap-5">
            <EarlierStepsFields w={w} initialLeague={initialLeague} />
            <input type="hidden" name="prep" value={JSON.stringify(w.prep)} />
            <input type="hidden" name="reclub_meet_code" value={w.reclub.code} />
            <input type="hidden" name="reclub_auto_sync" value={w.reclub.code && w.reclub.autoSync ? "1" : "0"} />
            <div hidden={w.step !== 5}>
              <StepDetail w={w} venues={venues} presets={presets} hourRates={hourRates} />
            </div>
            {w.step === 6 && (
              <StepPersiapan w={w} coaches={coaches} picOptions={picOptions} venues={venues} hourRates={hourRates} />
            )}
            <StepErrors messages={w.stepErrors} />
            <div className="flex justify-between gap-2">
              {back}
              {w.step === 5 ? (
                <button key="next-5" type="button" onClick={w.next} className="btn btn-volt min-h-11">Lanjut →</button>
              ) : (
                <button key="submit" type="submit" className="btn btn-coral text-ink min-h-11">Buat Event</button>
              )}
            </div>
          </ActionForm>
        </div>
      )}
    </div>
  );
}

function StepErrors({ messages }: { messages: string[] }) {
  if (!messages.length) return null;
  return (
    <div role="alert" className="bg-loss/12 rounded-xl px-4 py-3 flex flex-col gap-1">
      {messages.map((m) => <ErrorText key={m}>{m}</ErrorText>)}
    </div>
  );
}

function Stepper({ w }: { w: EventWizard }) {
  return (
    <div className="flex gap-1.5 p-1 rounded-card bg-ink-3">
      {STEPS.map((s) => {
        const on = s.n === w.step;
        const done = s.n < w.step;
        return (
          <button
            key={s.n}
            type="button"
            onClick={() => w.back(s.n)}
            disabled={!done}
            aria-current={on ? "step" : undefined}
            aria-label={`Langkah ${s.n}: ${s.label}`}
            className={`flex-1 basis-0 border-none rounded-tile min-h-12 px-2 py-1.5 text-sm font-bold flex items-center justify-center gap-2 disabled:cursor-default disabled:opacity-100 ${
              on ? "bg-volt text-indigo" : done ? "bg-transparent text-snow" : "bg-transparent text-snow/50"
            }`}
          >
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs flex-none ${on ? "bg-indigo/15" : "bg-snow/12"}`}>{done ? "✓" : s.n}</span>
            {/* phones show the numbers only; labels from sm up */}
            <span className="hidden sm:inline">{s.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Steps 1–3 as hidden inputs of the final form (see createCompetition for the fields). */
function EarlierStepsFields({ w, initialLeague }: { w: EventWizard; initialLeague?: import("./useEventWizard").InitialLeagueContext }) {
  if (w.isMabar) {
    return (
      <>
        <input type="hidden" name="event_type" value="mabar" />
        <input type="hidden" name="mabar_format" value={w.mabar.format ?? ""} />
        <input type="hidden" name="rounds" value={w.mabar.rounds} />
        {w.fixed
          ? <input type="hidden" name="teams" value={JSON.stringify(w.teams.filled)} />
          : w.mabar.picked.map((id) => <input key={id} type="hidden" name="player_ids" value={id} />)}
        <input type="hidden" name="quota" value={w.mabar.quota} />
        <input type="hidden" name="score_mode" value={w.mabar.scoreMode} />
        <input type="hidden" name="points_target" value={w.mabar.scoreTarget} />
      </>
    );
  }
  return (
    <>
      <input type="hidden" name="event_type" value="kompetisi" />
      <input type="hidden" name="num_teams" value={w.kompetisi.numTeams ?? ""} />
      <input type="hidden" name="num_groups" value={w.kompetisi.numGroups ?? ""} />
      <input type="hidden" name="advance_per_group" value={w.kompetisi.advance ?? ""} />
      <input type="hidden" name="teams" value={JSON.stringify(w.teams.filled)} />
      {initialLeague?.leagueId && <input type="hidden" name="league_id" value={initialLeague.leagueId} />}
      {initialLeague?.volumeId && <input type="hidden" name="league_volume_id" value={initialLeague.volumeId} />}
      {initialLeague?.volumeNum && <input type="hidden" name="volume_number" value={initialLeague.volumeNum} />}
    </>
  );
}

function StepPersiapan({
  w,
  coaches,
  picOptions,
  venues,
  hourRates,
}: {
  w: EventWizard;
  coaches: CoachOption[];
  picOptions: string[];
  venues: Venue[];
  hourRates: CourtHourRate[];
}) {
  const selectedCoach = coaches.find((c) => c.id === w.prep.coach_id);
  const waLink = selectedCoach?.whatsapp
    ? coachConfirmWaLink({
        phone: selectedCoach.whatsapp,
        coachName: selectedCoach.name,
        title: w.type === "mabar" ? "Mabar Padel" : w.details.title || "Turnamen Padel",
        day: w.details.eventDate ? formatSessionDay(w.details.eventDate) : null,
        time: w.details.startTime ? w.details.startTime.slice(0, 5) : null,
        durationHours: Number(w.details.durationHours) || 2,
        venue: venues.find((v) => v.id === w.details.venueId)?.name ?? null,
      })
    : null;

  return (
    <StepSection title="Persiapan" sub="Opsional, bisa dilengkapi nanti di halaman event.">
      <PrepFields
        value={w.prep}
        onChange={w.setPrep}
        coaches={coaches}
        picOptions={picOptions}
        context={prepContext({
          venueId: w.details.venueId || null,
          venueName: venues.find((v) => v.id === w.details.venueId)?.name ?? null,
          courts: w.details.venueCourts.filter((c) => w.details.courtIds.includes(c.id)),
          hourRates,
          eventDate: w.details.eventDate || null,
          startTime: w.details.startTime || null,
          durationHours: Number(w.details.durationHours),
        })}
        coachExtra={
          selectedCoach ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {!selectedCoach.hasWhatsapp ? (
                <span className="text-caption text-coral-soft">
                  Nomor WA {selectedCoach.name} belum diisi di data coach.
                </span>
              ) : waLink ? (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn min-h-11 px-4 whitespace-nowrap inline-flex items-center gap-2"
                >
                  Kirim konfirmasi WA (wa.me)
                </a>
              ) : null}
              <span className="text-caption text-snow/65">
                Buka WhatsApp untuk konfirmasi jadwal ke {selectedCoach.name}.
              </span>
            </div>
          ) : (
            <p className="m-0 text-caption text-snow/65">
              Konfirmasi WA ke coach bisa dikirim lewat link wa.me setelah coach dipilih.
            </p>
          )
        }
      />
    </StepSection>
  );
}
