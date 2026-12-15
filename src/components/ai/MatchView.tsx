"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { formatDayMonth } from "@/lib/format";
import {
  ratingChipClass,
  type AiMatchDetail,
  type AiMatchMoment,
  type AiMatchStat,
  type AiPlayerHeatmap,
} from "@/lib/basecampAi";
import { CourtHeatmapCanvas, HeatmapActivityLegend } from "./CourtHeatmapCanvas";
import { VideoControls, handleVideoKey } from "./VideoControls";

const TEAM_COLOR = { A: "#22C55E", B: "#FF5A3C" } as const;

/** Buttons whose feature isn't built yet: visible (so the layout matches the design) but inert. */
const soonProps = { disabled: true, title: "Segera hadir", "aria-disabled": true } as const;

function overallWinner(sets: { a: number; b: number }[]): "A" | "B" | null {
  if (!sets.length) return null;
  if (sets.length === 1) {
    if (sets[0].a > sets[0].b) return "A";
    if (sets[0].b > sets[0].a) return "B";
    return null;
  }
  const wonA = sets.filter((s) => s.a > s.b).length;
  const wonB = sets.filter((s) => s.b > s.a).length;
  if (wonA > wonB) return "A";
  if (wonB > wonA) return "B";
  const sumA = sets.reduce((acc, s) => acc + s.a, 0);
  const sumB = sets.reduce((acc, s) => acc + s.b, 0);
  return sumA === sumB ? null : sumA > sumB ? "A" : "B";
}

function VideoPanel({
  match,
  videoRef,
  nowPlaying,
}: {
  match: AiMatchDetail;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  nowPlaying: AiMatchMoment | null;
}) {
  const [view, setView] = useState<"tracking" | "2d">("tracking");
  const winner = overallWinner(match.sets);
  const isSingleScore = match.sets.length === 1 && (match.summaryTotals?.scoreMode === "americano" || Math.max(match.sets[0]?.a ?? 0, match.sets[0]?.b ?? 0) > 7);
  const activeVideoUrl = view === "2d" && match.video2dUrl ? match.video2dUrl : match.videoUrl;

  const switchView = (next: "tracking" | "2d") => {
    if (next === view) return;
    const v = videoRef.current;
    const resumeTime = v ? v.currentTime : 0;
    const wasPlaying = v ? !v.paused : false;
    setView(next);
    if (v && match.video2dUrl) {
      const restore = () => {
        v.currentTime = resumeTime;
        if (wasPlaying) void v.play().catch(() => {});
        v.removeEventListener("loadedmetadata", restore);
      };
      v.addEventListener("loadedmetadata", restore);
    }
  };

  return (
    <section aria-label="Video match" className="rounded-[20px] bg-indigo text-snow overflow-hidden" onKeyDown={(e) => handleVideoKey(e, videoRef.current)}>
      <div className="relative aspect-video bg-[#1F4A2E]">
        {activeVideoUrl ? (
          <video ref={videoRef} src={activeVideoUrl} controls playsInline className="absolute inset-0 w-full h-full object-contain bg-ink" />
        ) : (
          <>
            <div aria-hidden className="absolute left-[16%] right-[16%] top-[12%] bottom-[6%] border-2 border-snow/50 [transform:perspective(500px)_rotateX(38deg)] origin-bottom" />
            <div aria-hidden className="absolute left-[10%] right-[10%] top-[46%] h-[3px] bg-snow/70" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
              <span className="w-16 h-16 rounded-full bg-ink/70 flex items-center justify-center">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M8 5v14l11-7Z" />
                </svg>
              </span>
              <span className="text-caption text-snow/80">Video sedang disiapkan</span>
            </div>
          </>
        )}
        <div className="absolute left-3.5 top-3.5 px-3 py-1.5 rounded-full bg-ink/80 text-caption font-semibold pointer-events-none">
          Sedang diputar · {nowPlaying ? `${nowPlaying.time} ${nowPlaying.label}` : "Full match"}
        </div>
      </div>
      {activeVideoUrl && <VideoControls videoRef={videoRef} className="px-5 pt-3" />}

      <div className="flex flex-wrap items-center gap-[18px] px-5 py-4">
        <div
          className="flex-1 min-w-[260px] grid gap-2 items-center text-sm"
          style={{ gridTemplateColumns: `minmax(0,1fr) repeat(${match.sets.length}, ${isSingleScore ? "48px" : "36px"})` }}
        >
          <span className="text-3xs md:text-[11px] font-bold tracking-[0.1em] text-[#B9B5D6]">HASIL</span>
          {match.sets.map((_, i) => (
            <span key={i} className="text-3xs md:text-[11px] text-[#B9B5D6] text-center">
              {isSingleScore ? "PTS" : `S${i + 1}`}
            </span>
          ))}
          {(["A", "B"] as const).map((team) => (
            <TeamRow key={team} team={team} names={team === "A" ? match.teamA : match.teamB} sets={match.sets} winner={winner === team} />
          ))}
        </div>
        <div role="group" aria-label="Tampilan video" className="flex gap-1.5">
          {(
            [
              ["tracking", "Tracking"],
              ["2d", "Peta 2D"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => switchView(id)}
              className={`h-10 px-3.5 rounded-full text-caption font-semibold cursor-pointer ${
                view === id ? "bg-snow text-ink border-0" : "bg-transparent text-snow border border-[#5E5A9B]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function TeamRow({ team, names, sets, winner }: { team: "A" | "B"; names: string[]; sets: { a: number; b: number }[]; winner: boolean }) {
  return (
    <>
      <span className={`flex items-center gap-2 min-w-0 ${winner ? "font-bold" : "font-semibold pl-4"}`}>
        {winner && <span className="w-2 h-2 rounded-full bg-volt flex-none" />}
        <span className="truncate">
          TIM {team} · {names.join(" / ")}
        </span>
      </span>
      {sets.map((s, i) => {
        const mine = team === "A" ? s.a : s.b;
        const theirs = team === "A" ? s.b : s.a;
        const last = i === sets.length - 1;
        return (
          <span
            key={i}
            className={`h-[30px] rounded-md flex items-center justify-center ${mine > theirs ? "font-bold" : ""} ${
              last && mine > theirs ? "bg-volt text-ink" : "bg-[#2C2670]"
            }`}
          >
            {mine}
          </span>
        );
      })}
    </>
  );
}

function momentMatchesKey(m: AiMatchMoment, key: string): boolean {
  if (m.statKeys && m.statKeys.length > 0) {
    return m.statKeys.includes(key);
  }
  return m.statKey === key;
}

/**
 * Dark-theme Point-Based Match Summary Card matching `docs/AI_SUM/1.webp`:
 *   - Full-time scoreboard header with Team A / Team B names, score, and match duration
 *   - 10 proportional comparison bars (leading side highlighted in emerald green, interactive filter on point bars)
 *   - Bottom 2x2 summary totals (`Longest rally`, `Average rally`, `Total shots`, `Points played`)
 */
function MatchSummaryCard({
  match,
  activeKey,
  onSelectKey,
}: {
  match: AiMatchDetail;
  activeKey: string | null;
  onSelectKey: (next: string | null) => void;
}) {
  const winner = overallWinner(match.sets);
  const totals = match.summaryTotals;
  const durationText = totals?.durationLabel || match.timeRange;
  const scoreLineA = match.sets.map((s) => s.a).join(" ");
  const scoreLineB = match.sets.map((s) => s.b).join(" ");

  const hasClipsFor = (key: string) => match.moments.some((m) => momentMatchesKey(m, key));

  const renderStatRow = (s: AiMatchStat) => {
    const canFilter = (s.filterable ?? true) && hasClipsFor(s.key);
    const on = activeKey === s.key;
    const valA = s.displayA ?? String(s.a);
    const valB = s.displayB ?? String(s.b);

    const aBetter = s.lowerIsBetter ? s.a < s.b : s.a > s.b;
    const bBetter = s.lowerIsBetter ? s.b < s.a : s.b > s.a;
    // For Unforced Errors, bar width reflects actual volume while green highlights the cleaner (lower-error) team
    const barLeftGreen = aBetter || (!aBetter && !bBetter);
    const barRightGreen = bBetter;

    const inner = (
      <>
        <span className="flex items-center justify-between w-full gap-2 text-xs md:text-[13px]">
          <span className={`font-semibold tabular-nums ${aBetter ? "text-white" : "text-[#D1D5DB]"}`}>{valA}</span>
          <span className="flex-1 min-w-0 text-center text-[#D1D5DB] truncate inline-flex items-center justify-center gap-1.5">
            {s.label}
            {canFilter && (
              <span className={`text-[10px] ${on ? "text-[#22C55E]" : "text-white/35"}`} aria-hidden="true">
                ▶
              </span>
            )}
          </span>
          <span className={`font-semibold tabular-nums ${bBetter ? "text-white" : "text-[#D1D5DB]"}`}>{valB}</span>
        </span>
        <span className="flex gap-1.5 w-full mt-1.5">
          <span
            className={`h-[6px] rounded-full transition-all ${barLeftGreen ? "bg-[#1DB954]" : "bg-[#475569]"}`}
            style={{ flex: Math.max(s.a, 0.02) }}
          />
          <span
            className={`h-[6px] rounded-full transition-all ${barRightGreen ? "bg-[#1DB954]" : "bg-[#475569]"}`}
            style={{ flex: Math.max(s.b, 0.02) }}
          />
        </span>
      </>
    );

    if (!canFilter) {
      return (
        <div key={s.key} className="flex flex-col w-full px-2.5 py-2 rounded-xl">
          {inner}
        </div>
      );
    }

    return (
      <button
        key={s.key}
        type="button"
        aria-pressed={on}
        onClick={() => onSelectKey(on ? null : s.key)}
        className={`flex flex-col w-full px-2.5 py-2 rounded-xl text-left cursor-pointer border transition-colors ${
          on ? "bg-white/10 border-[#22C55E]/60" : "bg-transparent border-transparent hover:bg-white/5"
        }`}
      >
        {inner}
      </button>
    );
  };

  const canFilterLongest = hasClipsFor("longest_rally");
  const longestOn = activeKey === "longest_rally";

  return (
    <div className="rounded-[20px] bg-[#131519] text-snow border border-white/8 p-5 md:p-6 flex flex-col gap-4 shadow-sm">
      {/* Top Full-Time Header (`1.webp`) */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 pb-4 border-b border-white/10">
        <div className="text-center min-w-0">
          <div className="font-display font-bold text-base md:text-lg text-white">Team A</div>
          <div className="text-xs text-[#9CA3AF] truncate mt-0.5">{match.teamA.join(" & ")}</div>
          <div className={`font-display font-bold text-2xl md:text-[28px] mt-1.5 tabular-nums ${winner === "A" ? "text-[#22C55E]" : "text-white"}`}>
            {scoreLineA}
          </div>
        </div>

        <div className="text-center px-2 flex flex-col items-center gap-0.5">
          <span className="text-[10px] font-semibold tracking-[0.12em] uppercase text-[#9CA3AF]">FULL TIME</span>
          <span className="font-display font-bold text-sm text-white">VS</span>
          <span className="text-xs text-[#9CA3AF]">{durationText}</span>
        </div>

        <div className="text-center min-w-0">
          <div className="font-display font-bold text-base md:text-lg text-white">Team B</div>
          <div className="text-xs text-[#9CA3AF] truncate mt-0.5">{match.teamB.join(" & ")}</div>
          <div className={`font-display font-bold text-2xl md:text-[28px] mt-1.5 tabular-nums ${winner === "B" ? "text-[#22C55E]" : "text-white"}`}>
            {scoreLineB}
          </div>
        </div>
      </div>

      {/* Team Sub-header */}
      <div className="flex items-center justify-between px-2.5 text-xs text-[#9CA3AF]">
        <span>Team A</span>
        <span className="text-[11px] text-[#6B7280]">Tap metric ▶ = filter poin</span>
        <span>Team B</span>
      </div>

      {/* 10 Point-Based Comparison Bars */}
      <div className="flex flex-col gap-1">{match.stats.map(renderStatRow)}</div>

      {/* Bottom 2x2 Rally & Point Totals (`1.webp`) */}
      {totals && (
        <div className="pt-4 border-t border-white/10 flex flex-col gap-3.5">
          <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 px-1">
            {canFilterLongest ? (
              <button
                type="button"
                aria-pressed={longestOn}
                onClick={() => onSelectKey(longestOn ? null : "longest_rally")}
                className={`text-left p-2 -m-2 rounded-xl cursor-pointer border transition-colors ${
                  longestOn ? "bg-white/10 border-[#22C55E]/60" : "bg-transparent border-transparent hover:bg-white/5"
                }`}
              >
                <span className="text-xs text-[#9CA3AF] flex items-center gap-1">
                  Longest rally <span className="text-[10px] text-[#22C55E]">▶</span>
                </span>
                <b className="block font-display font-bold text-lg text-white mt-0.5">{totals.longestRallyShots} shots</b>
              </button>
            ) : (
              <div>
                <span className="text-xs text-[#9CA3AF]">Longest rally</span>
                <b className="block font-display font-bold text-lg text-white mt-0.5">{totals.longestRallyShots} shots</b>
              </div>
            )}

            <div>
              <span className="text-xs text-[#9CA3AF]">Average rally</span>
              <b className="block font-display font-bold text-lg text-white mt-0.5">{totals.avgRallyShots} shots</b>
            </div>

            <div>
              <span className="text-xs text-[#9CA3AF]">Total shots</span>
              <b className="block font-display font-bold text-lg text-white mt-0.5">{totals.totalShots.toLocaleString("en-US")}</b>
            </div>

            <div>
              <span className="text-xs text-[#9CA3AF]">Points played</span>
              <b className="block font-display font-bold text-lg text-white mt-0.5">{totals.pointsPlayed.toLocaleString("en-US")}</b>
            </div>
          </div>

          <div className="px-1 text-[11px] text-[#8E96A4]">
            {totals.scoreSource === "resmi"
              ? "Skor resmi pertandingan · metrik dihitung dari tracking poin & posisi lapangan."
              : "Perhitungan poin otomatis Basecamp AI (format Americano · 1 rally = 1 poin)."}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Dual Side-by-Side Partner Court Heatmap Card matching `docs/AI_SUM/2.webp`,
 * with a `Team A` / `Team B` switcher so all 4 players in the match can be inspected.
 */
function DualTeamHeatmapCard({
  heatmaps,
}: {
  heatmaps: { A: AiPlayerHeatmap[]; B: AiPlayerHeatmap[] };
}) {
  const [team, setTeam] = useState<"A" | "B">("A");
  const pair = heatmaps[team] ?? [];
  if (pair.length === 0) return null;

  return (
    <section aria-label="Heatmap posisi pemain" className="rounded-[20px] bg-[#16181C] text-snow border border-white/8 p-5 md:p-7 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 font-display font-bold text-xl text-white">Court Positioning Heatmap</h2>
          <p className="m-0 mt-0.5 text-xs text-[#9CA3AF]">Distribusi area aktif pasangan selama match (sisi bawah = area tim sendiri)</p>
        </div>
        <div role="tablist" aria-label="Pilih tim heatmap" className="inline-flex p-1 rounded-full bg-white/8 border border-white/10">
          {(["A", "B"] as const).map((t) => {
            const active = team === t;
            return (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTeam(t)}
                className={`h-8 px-4 rounded-full text-xs font-bold cursor-pointer border-0 transition-colors ${
                  active ? "bg-[#22C55E] text-[#0B1410]" : "bg-transparent text-[#D1D5DB] hover:text-white"
                }`}
              >
                Team {t}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 md:gap-8 justify-items-center py-1">
        {pair.map((p) => (
          <div key={p.id} className="flex flex-col items-center gap-3 w-full max-w-[230px]">
            <div className="text-center min-w-0 w-full">
              <div className="font-display font-bold text-lg md:text-[22px] text-white truncate">{p.shortName || p.name}</div>
              {(p.netPct !== undefined || p.distanceM !== undefined) && (
                <div className="text-[11px] text-[#9CA3AF] mt-0.5">
                  {[p.netPct !== undefined && `Net ${p.netPct}%`, p.distanceM !== undefined && `${p.distanceM} m`].filter(Boolean).join(" · ")}
                </div>
              )}
            </div>
            <CourtHeatmapCanvas
              grid={p.grid}
              spots={p.spots}
              width={196}
              height={392}
              ariaLabel={`Heatmap lapangan ${p.name}`}
              className="rounded-[2px] shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
            />
          </div>
        ))}
      </div>

      <HeatmapActivityLegend />
    </section>
  );
}

/**
 * /match/[id]: video with live tracking & 2D radar toggle, point-based moments filtered by the
 * summary metric you tap, `1.webp` Match Summary card, `2.webp` Dual Team Heatmap card, and the
 * player's AI Coach card.
 */
export function MatchView({ match, profileHref }: { match: AiMatchDetail; profileHref?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [statKey, setStatKey] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const activeStat = match.stats.find((s) => s.key === statKey) ?? null;
  const activeFilterLabel = activeStat?.label ?? (statKey === "longest_rally" ? "Longest rally" : null);
  const moments = statKey ? match.moments.filter((m) => momentMatchesKey(m, statKey)) : match.moments.filter((m) => m.key);
  const nowPlaying = match.moments.find((m) => m.id === playing) ?? null;

  const play = (m: AiMatchMoment) => {
    setPlaying(m.id);
    const v = videoRef.current;
    if (v) {
      v.currentTime = m.startSec;
      void v.play().catch(() => {});
    }
  };
  const playAll = () => {
    const first = moments[0];
    if (first) play(first);
  };

  return (
    <div className="max-w-[1280px] mx-auto w-full box-border px-6 md:px-10 pt-7 pb-14 flex flex-col gap-[22px] text-ink">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="flex flex-wrap gap-1.5 text-caption text-ink/65">
            <Link href="/ai" className="text-inherit">
              Basecamp AI
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={match.event.href} className="text-inherit">
              {match.event.title} · {formatDayMonth(match.event.date)}
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page" className="text-ink font-semibold">
              {match.label}
            </span>
          </nav>
          <h1 className="mt-2 mb-1 font-display font-bold text-[28px] md:text-4xl tracking-[-0.02em]">{match.label} · Team A vs Team B</h1>
          <p className="m-0 text-ink/65">
            {match.venue} · {match.timeRange} · {match.teamA.join(" & ")} vs {match.teamB.join(" & ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" {...soonProps} className="h-[46px] px-[18px] rounded-full border border-[#DCD5C9] bg-white text-ink font-semibold text-sm disabled:opacity-60 disabled:cursor-not-allowed">
            Bagikan ke IG Story
          </button>
          {match.highlightUrl ? (
            <a href={match.highlightUrl} download className="h-[46px] px-[18px] rounded-full bg-coral text-ink font-semibold text-sm flex items-center no-underline">
              Download highlight
            </a>
          ) : (
            <button type="button" {...soonProps} className="h-[46px] px-[18px] rounded-full bg-coral text-ink font-semibold text-sm border-0 disabled:opacity-60 disabled:cursor-not-allowed">
              Download highlight
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-6 items-start">
        <div className="flex-[999_1_560px] min-w-0 flex flex-col gap-[22px]">
          <VideoPanel match={match} videoRef={videoRef} nowPlaying={nowPlaying} />

          <section aria-label="Momen" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="m-0 font-display font-bold text-2xl">Momen Poin</h2>
              <span className="text-sm text-ink/65">
                {activeFilterLabel ? `${moments.length} poin · ${activeFilterLabel}` : "Momen pencetakan poin penting"}
              </span>
              <button
                type="button"
                onClick={() => setStatKey(null)}
                disabled={!statKey}
                className="ml-auto h-[42px] px-4 rounded-full border border-[#DCD5C9] bg-white text-ink text-sm font-medium cursor-pointer disabled:cursor-default"
              >
                {statKey ? "Hapus filter" : "Momen penting"}
              </button>
              <button
                type="button"
                onClick={playAll}
                disabled={moments.length === 0}
                className="h-[42px] px-4 rounded-full border-0 bg-ink text-snow text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                ▶ Putar semua
              </button>
            </div>
            {moments.length === 0 ? (
              <div className="px-4 py-3 rounded-card border border-dashed border-ink/10 text-sm text-ink/45">Belum ada klip poin untuk filter ini.</div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] md:grid-cols-[repeat(auto-fill,minmax(185px,1fr))] gap-2.5">
                {moments.map((m) => {
                  const on = playing === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => play(m)}
                      aria-pressed={on}
                      className={`flex flex-col items-start min-h-[92px] p-3.5 rounded-2xl text-left text-ink cursor-pointer border ${
                        on ? "bg-[#FFF4D1] border-volt" : "bg-white border-[#ECE6DC] hover:border-ink/30"
                      }`}
                    >
                      <span className="flex items-center justify-between w-full gap-1.5 text-xs text-ink/65">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full" style={{ background: TEAM_COLOR[m.team] }} />
                          {m.time}
                        </span>
                        {m.shotCount !== undefined && <span className="text-[11px] text-ink/50">{m.shotCount} shots</span>}
                      </span>
                      <span className="mt-1.5 font-bold text-sm leading-snug">{m.label}</span>
                      <span className="mt-0.5 text-caption text-ink/65 line-clamp-1">{m.who}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {match.teamHeatmaps && <DualTeamHeatmapCard heatmaps={match.teamHeatmaps} />}
        </div>

        <aside aria-label="Statistik" className="flex-[1_1_350px] min-w-0 md:max-w-[430px] flex flex-col gap-4">
          <MatchSummaryCard match={match} activeKey={statKey} onSelectKey={setStatKey} />

          {match.me && (
            <div className="rounded-[20px] bg-ink text-snow p-5 flex flex-col gap-3.5">
              <div className="flex items-center gap-3">
                <span className={`w-[52px] h-[52px] flex-none rounded-[14px] text-ink flex items-center justify-center font-display font-bold text-xl ${ratingChipClass(match.me.rating)}`}>
                  {match.me.rating.toFixed(1)}
                </span>
                <div>
                  <div className="font-display font-bold text-lg">Rating kamu</div>
                  <div className="text-caption text-[#B9B5D6]">
                    {[match.me.tag && `Tag: ${match.me.tag}`, match.me.sessionRank && `terbaik #${match.me.sessionRank} di sesi`].filter(Boolean).join(" · ")}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs text-[#B9B5D6]">
                {[
                  ["Winners", match.me.winners],
                  [match.me.shotAccuracyPct !== undefined ? "Accuracy" : "Di net", match.me.shotAccuracyPct !== undefined ? `${match.me.shotAccuracyPct}%` : `${match.me.netPct}%`],
                  ["Net Control", `${match.me.netPct}%`],
                ].map(([label, v]) => (
                  <div key={label} className="p-2.5 rounded-[10px] bg-ink-2">
                    {label}
                    <b className="block text-[17px] text-snow">{v}</b>
                  </div>
                ))}
              </div>
              <p className="m-0 text-sm leading-[1.55] text-[#E3E0EC]">{match.me.note}</p>
              <div className="flex justify-between items-center text-caption">
                <span className="text-[#B9B5D6]">{match.me.noteByCoach ? "Catatan coach" : "Draft AI · menunggu catatan coach"}</span>
                {profileHref && (
                  <Link href={profileHref} className="text-volt font-semibold">
                    Profilku →
                  </Link>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
