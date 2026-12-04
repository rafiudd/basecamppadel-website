import Link from "next/link";
import { matchHistory, type EventEntry, type NextSession } from "@/lib/coachingRules";
import { NextSessionCard } from "./SideCards";
import { EventHistoryRow, HistoryCardHead, MatchHistoryRow, historyCard } from "@/components/player/HistoryRows";
import { FINAL_STAGE_LABEL, type FinalStage } from "@/lib/competition";
import { formatDayMonthYear, formatPointsDelta, winRate } from "@/lib/format";
import { primaryButton } from "@/components/account/styles";

const card = "bg-white border border-ink/8 rounded-2xl p-5 md:p-6 flex flex-col text-ink";

const shortDate = (iso: string) => formatDayMonthYear(iso).replace(/ \d{4}$/, "");

/** "Grup B · 2 menang", "Peringkat 2", "Rapor tersedia", … */
function detail(e: EventEntry): string {
  if (e.kind === "coaching") return "Rapor tersedia";
  const won = e.wins ? `${e.wins} menang` : "";
  if (e.award?.stage === "mabar") return e.award.rank ? `Peringkat ${e.award.rank}` : "Ikut serta";
  if (e.award?.stage === "group") return [e.matches.find((m) => m.section)?.section ?? "Fase grup", won].filter(Boolean).join(" · ");
  if (e.award) return [FINAL_STAGE_LABEL[e.award.stage as FinalStage] ?? e.award.stage, won].filter(Boolean).join(" · ");
  return [won, e.losses ? `${e.losses} kalah` : ""].filter(Boolean).join(" · ") || "Ikut serta";
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-white border border-ink/8 rounded-card px-4 py-3.5 min-w-0">
      <div className="text-2xs text-ink/60 uppercase tracking-tag truncate">{label}</div>
      <div className="font-display font-bold text-2xl text-indigo mt-1">{value}</div>
      {sub && <div className="text-xs text-ink/55 mt-0.5">{sub}</div>}
    </div>
  );
}

/**
 * D.5 (per the "Riwayat event" design): totals, every event (coaching sessions included, with their
 * rapor), and every match. Points and W–L are the leaderboard's numbers (players.points / wins / losses).
 */
export function HistoryTab({
  entries,
  points,
  wins,
  losses,
  coachingSessions,
  nextSession,
  basePath = "/akun",
}: {
  entries: EventEntry[];
  points: number;
  wins: number;
  losses: number;
  coachingSessions: number;
  nextSession?: NextSession | null;
  basePath?: string;
}) {
  const matches = matchHistory(entries);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <Stat label="Event diikuti" value={entries.length} />
        <Stat label="Total poin" value={points} />
        <Stat label="Sesi coaching" value={coachingSessions} />
        <Stat label="Match W–L" value={`${wins}–${losses}`} sub={wins + losses ? `${winRate(wins, losses)}% menang` : undefined} />
      </div>

      {entries.length === 0 ? (
        <section className={`${card} gap-3 items-start`}>
          <p className="m-0 text-sm text-ink/65">Belum ada event yang tercatat. Ikut mabar atau event pertamamu!</p>
          <Link href="/jadwal" className={primaryButton}>Lihat jadwal</Link>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-5 md:gap-6 items-start">
          <section className={historyCard}>
            <HistoryCardHead title="Riwayat event" meta={`Total ${points} poin`} />
            {entries.map((e) => (
              <EventHistoryRow
                key={e.key}
                date={shortDate(e.date)}
                title={e.title}
                kind={e.kind}
                detail={detail(e)}
                points={e.points ? `${formatPointsDelta(e.points)} poin` : null}
                action={
                  e.reportId ? (
                    <Link href={`${basePath}?tab=catatan`} className="text-caption font-bold text-indigo no-underline whitespace-nowrap">
                      Lihat rapor →
                    </Link>
                  ) : undefined
                }
              />
            ))}
          </section>

          <div className="flex flex-col gap-5">
            <section className={historyCard}>
              <HistoryCardHead title="Match terakhir" meta={matches.length ? `${matches.length} match tercatat` : undefined} />
              {matches.length === 0 ? (
                <p className="m-0 py-3 text-sm text-ink/60">Belum ada match yang tercatat.</p>
              ) : (
                matches.map((m) => (
                  <MatchHistoryRow
                    key={m.id}
                    vs={`vs ${m.opponent || "—"}`}
                    meta={[m.partner && `bareng ${m.partner}`, m.label].filter(Boolean).join(" · ")}
                    score={m.score}
                    result={m.result}
                  />
                ))
              )}
            </section>
            <NextSessionCard session={nextSession} />
          </div>
        </div>
      )}
    </div>
  );
}
