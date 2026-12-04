import Link from "next/link";
import type { CoachReport } from "@/lib/coachingRules";
import { formatDayMonthYear } from "@/lib/format";

/** Progress toward the next pin, from evaluateMissions (src/lib/pinJourney.ts). */
export type PinProgress = { from: string; to: string; done: number; total: number };

/**
 * "Catatan Coach" from the v3 profile design (dark sidebar card): the latest note, the next practice
 * focus, and progress toward the next pin. `aiDraft` adds the "+ DATA AI" badge once coach notes
 * start from a Basecamp AI draft (the coach still writes the final text).
 */
export function CoachNoteCard({
  report,
  pin,
  aiDraft = false,
  basePath = "/akun",
}: {
  report: CoachReport;
  pin?: PinProgress | null;
  aiDraft?: boolean;
  basePath?: string;
}) {
  const s = report.session;
  const focus = report.next_practice[0];
  const pct = pin && pin.total > 0 ? Math.round((pin.done / pin.total) * 100) : 0;

  return (
    <section aria-label="Catatan coach" className="rounded-[20px] bg-ink text-snow p-5 md:p-[22px] flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="m-0 font-display font-bold text-xl">Catatan Coach</h2>
        {aiDraft && <span className="px-2 py-0.5 rounded-full bg-volt text-ink text-3xs font-bold">+ DATA AI</span>}
        <Link href={`${basePath}?tab=catatan`} className="ml-auto text-sm font-semibold text-volt no-underline hover:underline">
          Lihat semua →
        </Link>
      </div>
      <div className="text-caption text-[#B9B5D6]">
        {[s.coach_name && `Coach ${s.coach_name}`, s.title, formatDayMonthYear(s.session_date)].filter(Boolean).join(" · ")}
      </div>
      {report.evaluation.length > 0 && (
        <p className="m-0 text-sm leading-[1.6] text-[#E3E0EC] whitespace-pre-line">{report.evaluation.join("\n")}</p>
      )}
      {focus && (
        <div className="p-3 rounded-xl bg-ink-2 text-sm leading-prose">
          <span className="text-volt font-bold">Fokus latihan:</span> {focus}
        </div>
      )}
      {pin && pin.total > 0 && (
        <div className="p-3 rounded-xl bg-ink-2 text-caption">
          <div className="flex justify-between gap-2">
            <span>
              Journey Pin · {pin.from} → {pin.to}
            </span>
            <b>
              {pin.done} / {pin.total}
            </b>
          </div>
          <div className="h-1.5 mt-2 rounded-full bg-[#34303F]">
            <div className="h-1.5 rounded-full bg-volt" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      <div className="text-xs text-[#B9B5D6]">Cuma kamu dan coach yang bisa lihat bagian ini.</div>
    </section>
  );
}
