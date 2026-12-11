"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { formatDayMonth } from "@/lib/format";
import { ratingChipClass, type AiMatchDetail, type AiMatchMoment } from "@/lib/basecampAi";
import { VideoControls, handleVideoKey } from "./VideoControls";

const TEAM_COLOR = { A: "#1B1650", B: "#FF5A3C" } as const;

/** Buttons whose feature isn't built yet: visible (so the layout matches the design) but inert. */
const soonProps = { disabled: true, title: "Segera hadir", "aria-disabled": true } as const;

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
  const setsWonA = match.sets.filter((s) => s.a > s.b).length;
  const setsWonB = match.sets.filter((s) => s.b > s.a).length;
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
          style={{ gridTemplateColumns: `minmax(0,1fr) repeat(${match.sets.length}, 36px)` }}
        >
          <span className="text-3xs md:text-[11px] font-bold tracking-[0.1em] text-[#B9B5D6]">HASIL</span>
          {match.sets.map((_, i) => (
            <span key={i} className="text-3xs md:text-[11px] text-[#B9B5D6] text-center">
              S{i + 1}
            </span>
          ))}
          {(["A", "B"] as const).map((team) => (
            <TeamRow key={team} team={team} names={team === "A" ? match.teamA : match.teamB} sets={match.sets} winner={team === "A" ? setsWonA > setsWonB : setsWonB > setsWonA} />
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

/**
 * /match/[id] from the v3 design: video with the set score, moments filtered by the stat you tap,
 * team stats, and the signed-in player's rating. Sharing and the 2D map aren't built yet.
 */
export function MatchView({ match, profileHref }: { match: AiMatchDetail; profileHref?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [statKey, setStatKey] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const stat = match.stats.find((s) => s.key === statKey) ?? null;
  const moments = stat ? match.moments.filter((m) => m.statKey === stat.key) : match.moments.filter((m) => m.key);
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
          <h1 className="mt-2 mb-1 font-display font-bold text-[28px] md:text-4xl tracking-[-0.02em]">{match.label} · Tim A vs Tim B</h1>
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
              <h2 className="m-0 font-display font-bold text-2xl">Momen</h2>
              <span className="text-sm text-ink/65">{stat ? `${moments.length} klip · ${stat.label}` : "Momen penting match ini"}</span>
              <button
                type="button"
                onClick={() => setStatKey(null)}
                disabled={!stat}
                className="ml-auto h-[42px] px-4 rounded-full border border-[#DCD5C9] bg-white text-ink text-sm font-medium cursor-pointer disabled:cursor-default"
              >
                {stat ? "Hapus filter" : "Momen penting"}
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
              <div className="px-4 py-3 rounded-card border border-dashed border-ink/10 text-sm text-ink/45">Belum ada momen untuk statistik ini.</div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] md:grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2.5">
                {moments.map((m) => {
                  const on = playing === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => play(m)}
                      aria-pressed={on}
                      className={`flex flex-col items-start min-h-[88px] p-3.5 rounded-2xl text-left text-ink cursor-pointer border ${
                        on ? "bg-[#FFF4D1] border-volt" : "bg-white border-[#ECE6DC] hover:border-ink/30"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-xs text-ink/65">
                        <span className="w-2 h-2 rounded-full" style={{ background: TEAM_COLOR[m.team] }} />
                        {m.time}
                      </span>
                      <span className="mt-1.5 font-bold text-input">{m.label}</span>
                      <span className="mt-0.5 text-caption text-ink/65">{m.who}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside aria-label="Statistik" className="flex-[1_1_340px] min-w-0 md:max-w-[420px] flex flex-col gap-4">
          <div className="rounded-[20px] bg-white border border-[#ECE6DC] p-5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h2 className="m-0 font-display font-bold text-xl">Statistik match</h2>
              <span className="text-xs text-ink/65">Tap angka = tonton</span>
            </div>
            <div className="flex justify-between text-xs font-bold tracking-[0.08em]">
              <span className="text-indigo">TIM A</span>
              <span className="text-[#C2381E]">TIM B</span>
            </div>
            {match.stats.map((s) => {
              const on = statKey === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setStatKey(on ? null : s.key)}
                  className={`flex flex-col w-full p-2.5 rounded-[14px] text-ink cursor-pointer border ${on ? "bg-[#FFF4D1] border-volt" : "bg-transparent border-transparent hover:bg-ink/3"}`}
                >
                  <span className="flex items-center justify-between w-full gap-2">
                    <span className="flex-none inline-flex items-center gap-1 h-[30px] px-2.5 rounded-full text-sm font-bold whitespace-nowrap bg-indigo text-snow">▶ {s.a}</span>
                    <span className="flex-1 min-w-0 text-center text-sm text-ink/80">{s.label}</span>
                    <span className="flex-none inline-flex items-center gap-1 h-[30px] px-2.5 rounded-full text-sm font-bold whitespace-nowrap bg-coral text-ink">▶ {s.b}</span>
                  </span>
                  <span className="flex gap-1 w-full mt-2">
                    <span className="h-[5px] rounded-sm bg-indigo" style={{ flex: Math.max(s.a, 0.001) }} />
                    <span className="h-[5px] rounded-sm bg-coral" style={{ flex: Math.max(s.b, 0.001) }} />
                  </span>
                </button>
              );
            })}
          </div>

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
                  ["Lari", `${match.me.distanceM} m`],
                  ["Di net", `${match.me.netPct}%`],
                  ["Winner", match.me.winners],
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
