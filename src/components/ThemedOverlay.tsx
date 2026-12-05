"use client";

import { useState } from "react";
import { DEFAULT_MATCH_SETS } from "@/lib/database.types";
import type { Stage } from "@/lib/competition";
import type { OverlayMatch, OverlayPlayer } from "@/lib/compData";
import { formatTimer, matchElapsedSeconds } from "@/lib/format";
import { DEFAULT_STAGE_NAME, type OverlayLogo, type OverlayTheme } from "@/lib/overlayThemes";
import { hasPairs, withSamplePhotos } from "@/lib/overlaySample";
import { useLiveMatch, useTick } from "@/lib/useLiveMatch";
import { CountdownBadge } from "./CountdownBadge";

/** "Penyisihan · Grup A", "Quarter Final", … — null for a match without a stage (mabar, blank). */
function roundLabel(theme: OverlayTheme, m: OverlayMatch | null): string | null {
  const stage = m?.stage as Stage | null | undefined;
  if (!stage) return null;
  const name = theme.stageName?.[stage] ?? DEFAULT_STAGE_NAME[stage];
  return stage === "group" && m?.group_label ? `${name} · Grup ${m.group_label}` : name;
}

function raceLabel(theme: OverlayTheme, m: OverlayMatch | null): string | null {
  const n = m?.stage ? theme.raceTo?.[m.stage as Stage] : undefined;
  return n ? `Race to ${n}` : null;
}

/** "Sabtu, 19 Desember 2026 · 19.00" in WIB. */
function longDate(iso: string): string {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).format(d);
  return `${date} · ${time}`;
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "?";

/** A logo, or its name as a text chip when there's no file yet / it fails to load. */
function Logo({ logo, height }: { logo: OverlayLogo; height: number }) {
  const [broken, setBroken] = useState(!logo.src);
  const light = logo.chip !== "none";
  height = Math.round(height * (logo.scale ?? 1));
  if (broken) {
    return (
      <div
        className="flex items-center justify-center rounded-xl px-3 max-w-full font-display font-bold uppercase tracking-[0.04em] text-center leading-[1.1]"
        style={{
          height,
          fontSize: Math.round(height * 0.28),
          background: light ? "#FBF7F1" : "transparent",
          color: light ? "#0B1640" : "#FBF7F1",
          border: light ? "none" : "2px solid rgba(251,247,241,0.5)",
        }}
      >
        {logo.name}
      </div>
    );
  }
  const img = (
    // eslint-disable-next-line @next/next/no-img-element -- static sponsor file, overlay has no Next Image loader
    <img
      src={logo.src}
      alt={logo.name}
      onError={() => setBroken(true)}
      // a server-rendered <img> can fail before hydration attaches onError — catch that on mount
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0) setBroken(true);
      }}
      className="h-full w-auto max-w-full object-contain"
    />
  );
  if (logo.text) {
    return (
      <div className="flex-none flex items-center gap-3" style={{ height }}>
        {/* fixed square for the mark: a max-w-full image in an unsized flex row collapses */}
        <div className="flex-none" style={{ width: height, height }}>
          {img}
        </div>
        <div className="flex-none font-display font-bold uppercase leading-[1.05] whitespace-pre text-snow" style={{ fontSize: Math.round(height * 0.3) }}>
          {logo.text}
        </div>
      </div>
    );
  }
  if (!light) return <div className="flex items-center justify-center" style={{ height, maxWidth: height * (logo.maxRatio ?? 2.6) }}>{img}</div>;
  return (
    <div className="rounded-xl bg-[#FBF7F1] overflow-hidden flex items-center justify-center max-w-full" style={{ height, padding: Math.round(height * 0.12) }}>
      {img}
    </div>
  );
}

function Backdrop({ theme }: { theme: OverlayTheme }) {
  const { bg, bgDeep, accent } = theme.colors;
  return (
    <>
      <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse 80% 70% at 50% 42%, ${bg} 0%, ${bgDeep} 100%)` }} />
      {/* the diagonal light split of the event poster */}
      <div
        className="absolute inset-0 opacity-25"
        style={{ background: `linear-gradient(115deg, transparent 0%, transparent 44%, ${accent}55 50%, transparent 56%, transparent 100%)` }}
      />
      <div className="absolute inset-0" style={{ background: `linear-gradient(to bottom, transparent 70%, ${bgDeep} 100%)` }} />
      {[
        [210, 300, 34],
        [1720, 250, 44],
        [1610, 640, 22],
        [300, 720, 26],
        [1780, 820, 18],
      ].map(([x, y, s], i) => (
        <div key={i} className="absolute text-snow/70 leading-none select-none" style={{ left: x, top: y, fontSize: s }}>
          ✦
        </div>
      ))}
    </>
  );
}

/** The card's title: organizer logo · "4TH Anniversary / PADEL TOURNAMENT", centered. */
function Header({ theme }: { theme: OverlayTheme }) {
  const { accent, accentSoft } = theme.colors;
  return (
    <div className="flex items-center justify-center gap-8">
      {theme.brand.map((l, i) => (
        <div key={l.name} className="flex items-center gap-8">
          {i > 0 && <span className="font-display text-[28px] text-snow/45">×</span>}
          <Logo logo={l} height={124} />
        </div>
      ))}
      <div className="w-[2px] h-24 bg-snow/30" />
      <div className="flex flex-col items-start leading-none">
        <div className="flex items-start gap-3">
          {theme.mark.eyebrow && <span className="font-display font-bold text-[30px] text-snow mt-1">{theme.mark.eyebrow}</span>}
          {theme.mark.script && (
            <span className="font-serif italic text-[72px] -mt-1.5" style={{ color: accentSoft, textShadow: `0 0 50px ${accent}55` }}>
              {theme.mark.script}
            </span>
          )}
        </div>
        <div className="font-display font-bold text-[26px] tracking-[0.26em] uppercase text-snow mt-2">{theme.mark.title}</div>
      </div>
    </div>
  );
}

function PairPhotos({ players, theme }: { players: OverlayPlayer[]; theme: OverlayTheme }) {
  return (
    <div className="flex items-center">
      {players.map((p, i) => (
        <div
          key={i}
          className="w-[170px] h-[170px] rounded-full overflow-hidden flex-none border-[5px]"
          style={{ borderColor: theme.colors.accent, marginLeft: i ? -36 : 0, background: theme.colors.bg }}
        >
          {p.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- player photo from storage
            <img src={p.photoUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover object-top" />
          ) : (
            <div className="w-full h-full flex items-center justify-center font-display font-bold text-[54px] text-snow">{initialsOf(p.name)}</div>
          )}
        </div>
      ))}
    </div>
  );
}

function PairSide({ players, teamName, theme, photos = true }: { players: OverlayPlayer[] | undefined; teamName: string; theme: OverlayTheme; photos?: boolean }) {
  const names = (players ?? []).map((p) => p.name);
  // a kompetisi team is auto-named "P1 / P2" — don't print the same names twice
  const showTeam = teamName && teamName !== names.join(" / ");
  return (
    <div className="flex-1 flex flex-col items-center gap-5 min-w-0">
      {photos && players?.length ? <PairPhotos players={players} theme={theme} /> : null}
      <div className="text-center min-w-0 max-w-full">
        <div className="font-display font-bold text-[34px] leading-[1.1] uppercase text-snow">
          {names.length
            ? names.map((n, i) => (
                <div key={i} className="truncate">
                  {i > 0 && <span style={{ color: theme.colors.accent }}>& </span>}
                  {n}
                </div>
              ))
            : teamName}
        </div>
        {showTeam && names.length > 0 && (
          <div className="font-sans font-semibold text-[20px] tracking-[0.12em] uppercase mt-1 truncate" style={{ color: theme.colors.accentSoft }}>
            {teamName}
          </div>
        )}
      </div>
    </div>
  );
}

/** Full-body cutouts of a pair, standing at one end of the VS panel and rising above it. */
function PairCutouts({ players, side }: { players: OverlayPlayer[]; side: "left" | "right" }) {
  return (
    <div className={`absolute bottom-0 h-[400px] flex items-end pointer-events-none ${side === "left" ? "-left-[40px]" : "-right-[40px] flex-row-reverse"}`}>
      {players.map((p, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- transparent cutout, overlay has no Next Image loader
        <img
          key={i}
          src={p.photoUrl ?? ""}
          alt=""
          className="w-auto object-contain object-bottom drop-shadow-[0_10px_30px_rgba(0,0,0,0.45)]"
          style={{ height: i ? 370 : 400, marginLeft: side === "left" && i ? -80 : 0, marginRight: side === "right" && i ? -80 : 0, zIndex: i ? 0 : 1 }}
        />
      ))}
    </div>
  );
}

function YoutubeIcon() {
  return (
    <svg width="44" height="31" viewBox="0 0 54 38" aria-hidden="true" className="flex-none">
      <rect width="54" height="38" rx="10" fill="#FF0000" />
      <polygon points="21,10 21,28 37,19" fill="#FFFFFF" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true" className="flex-none">
      <defs>
        <linearGradient id="ig-grad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#FEDA75" />
          <stop offset="0.35" stopColor="#FA7E1E" />
          <stop offset="0.65" stopColor="#D62976" />
          <stop offset="1" stopColor="#4F5BD5" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#ig-grad)" />
      <rect x="9" y="9" width="22" height="22" rx="7" fill="none" stroke="#FFF" strokeWidth="3" />
      <circle cx="20" cy="20" r="5.2" fill="none" stroke="#FFF" strokeWidth="3" />
      <circle cx="27" cy="13" r="1.8" fill="#FFF" />
    </svg>
  );
}

function SocialPill({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-none flex items-center gap-3 rounded-full border-2 border-snow/25 bg-[#0B1640]/40 px-6 py-3 font-display font-bold text-[18px] text-snow whitespace-nowrap">
      {children}
    </div>
  );
}

/** Bottom row like a broadcast card: LIVE ON pill · sponsor columns · Follow pill. */
function SponsorFooter({ theme }: { theme: OverlayTheme }) {
  return (
    <div className="absolute bottom-10 left-12 right-12 flex items-center justify-between gap-8">
      {theme.youtube ? (
        <SocialPill>
          <span className="tracking-[0.04em]">LIVE ON</span>
          <YoutubeIcon />
          <span className="uppercase tracking-[0.02em]">{theme.youtube}</span>
        </SocialPill>
      ) : (
        <div />
      )}

      <div className="flex items-stretch justify-center gap-6 min-w-0">
        {theme.sponsorGroups.map((g, i) => (
          <div key={g.label} className="flex items-stretch gap-6">
            {i > 0 && <div className="w-px bg-snow/25" />}
            <div className="flex flex-col items-center gap-3">
              <div className="font-sans font-medium text-[15px] tracking-[0.06em] text-snow/65 whitespace-nowrap">{g.label}:</div>
              {g.cols ? (
                <div className="grid gap-x-3 gap-y-2.5" style={{ gridTemplateColumns: `repeat(${g.cols}, 96px)` }}>
                  {g.logos.map((l) => (
                    <div key={l.name} className="h-[44px] flex items-center justify-center min-w-0">
                      <Logo logo={l} height={44} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-3">
                  {g.logos.map((l) => (
                    <Logo key={l.name} logo={l} height={g.logos.length > 1 ? 44 : 56} />
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {theme.instagram ? (
        <SocialPill>
          <span>Follow</span>
          <InstagramIcon />
          <span>@{theme.instagram}</span>
        </SocialPill>
      ) : (
        <div />
      )}
    </div>
  );
}

/** Off air: the full-screen "MATCH DAY" card — round, date, pair vs pair, sponsors. */
function MatchDayCard({ match, theme }: { match: OverlayMatch | null; theme: OverlayTheme }) {
  const pairs = hasPairs(match);
  const sides = [match?.team_a_players ?? [], match?.team_b_players ?? []];
  const cutouts = sides.every((ps) => ps.length > 0 && ps.every((p) => p.cutout && p.photoUrl));
  const meta = [roundLabel(theme, match), raceLabel(theme, match), match?.starts_at ? longDate(match.starts_at) : null].filter(Boolean);
  const { accent } = theme.colors;
  return (
    <>
      <Backdrop theme={theme} />
      <div className="absolute top-[80px] left-0 right-0">
        <Header theme={theme} />
      </div>

      {/* round · race to · date, sitting just above the VS panel */}
      <div className="absolute top-[352px] left-0 right-0 flex justify-center">
        <div className="flex items-center gap-5 font-display font-bold text-[26px] uppercase" style={{ color: theme.colors.accentSoft }}>
          {(meta.length ? meta : [match?.venue].filter(Boolean)).map((t, i) => (
            <span key={i} className="flex items-center gap-6">
              {i > 0 && <span className="w-[3px] h-7 bg-current opacity-60" />}
              {t}
            </span>
          ))}
        </div>
      </div>

      {pairs ? (
        <div className="absolute top-[410px] left-[180px] right-[180px] h-[340px]">
          {/* skewed panel like a broadcast VS card; content is un-skewed on top of it */}
          <div className="absolute inset-0 rounded-[28px] border-[5px] -skew-x-[8deg]" style={{ borderColor: accent, background: "rgba(11,22,64,0.55)", boxShadow: `0 0 50px ${accent}40` }} />
          {cutouts && <PairCutouts players={sides[0]} side="left" />}
          {cutouts && <PairCutouts players={sides[1]} side="right" />}
          <div className={`relative h-full flex items-center gap-8 ${cutouts ? "px-[330px]" : "px-16"}`}>
            <PairSide players={match?.team_a_players} teamName={match?.team_a_name ?? "Team A"} theme={theme} photos={!cutouts} />
            <div className="flex-none flex items-center font-display font-bold text-[72px] text-snow">
              <span className="-translate-y-4">V</span>
              <span className="w-[3px] h-28 bg-snow/40 rotate-[24deg] mx-2" />
              <span className="translate-y-4">S</span>
            </div>
            <PairSide players={match?.team_b_players} teamName={match?.team_b_name ?? "Team B"} theme={theme} photos={!cutouts} />
          </div>
        </div>
      ) : (
        <div className="absolute top-[520px] left-0 right-0 flex justify-center">
          <CountdownBadge startsAt={match?.starts_at ?? null} />
        </div>
      )}

      <SponsorFooter theme={theme} />
    </>
  );
}

function ScoreRow({ name, sets, game, serving, theme }: { name: string; sets?: number[] | null; game: string; serving: boolean; theme: OverlayTheme }) {
  const { accent, onAccent } = theme.colors;
  return (
    <div className="flex items-center gap-[18px]">
      <div className="w-[16px] h-[16px] rounded-full flex-none" style={{ background: serving ? accent : "transparent", boxShadow: serving ? `0 0 0 4px ${accent}40` : "none" }} />
      <div className="font-display font-bold text-[30px] uppercase text-snow flex-1 min-w-0 truncate">{name}</div>
      <div className="flex gap-2">
        {[sets?.[0] ?? DEFAULT_MATCH_SETS[0], sets?.[1] ?? DEFAULT_MATCH_SETS[1]].map((s, i) => (
          <div key={i} className="w-[46px] h-[46px] rounded-lg bg-snow/10 flex items-center justify-center font-display font-bold text-[24px] text-snow">
            {s}
          </div>
        ))}
      </div>
      <div
        className="w-16 h-16 rounded-[10px] flex items-center justify-center font-display font-bold text-[32px]"
        style={{ background: serving ? accent : "rgba(251,247,241,0.1)", color: serving ? onAccent : "#FBF7F1" }}
      >
        {game}
      </div>
    </div>
  );
}

/** On air: transparent over the camera, themed lower third + top bar. */
function ThemedScoreboard({ match, theme }: { match: OverlayMatch; theme: OverlayTheme }) {
  useTick(!!match.timer_running);
  const { accent, bgDeep, bg } = theme.colors;
  return (
    <>
      <div className="absolute left-0 right-0 bottom-0 h-[340px] pointer-events-none" style={{ background: `linear-gradient(to bottom, transparent 0%, ${bgDeep}bf 55%, ${bgDeep}f2 100%)` }} />

      <div className="absolute top-10 left-10 flex items-center gap-2.5 px-[22px] py-3 rounded-full backdrop-blur-[6px]" style={{ background: `${bgDeep}b3` }}>
        <div className="w-3 h-3 rounded-full bg-coral animate-livepulse" />
        <span className="font-display font-bold text-[22px] tracking-[0.06em] text-snow">LIVE</span>
      </div>
      <div className="absolute top-10 right-10 px-6 py-3 rounded-full backdrop-blur-[6px]" style={{ background: `${bgDeep}b3` }}>
        <span className="font-display font-bold text-[24px] tabular-nums" style={{ color: accent }}>
          {formatTimer(matchElapsedSeconds(match))}
        </span>
      </div>
      {/* just the event's own logos up top — the full sponsor list lives on the Match Day card */}
      <div className="absolute top-8 left-1/2 -translate-x-1/2 flex items-center gap-5 px-8 py-2.5 rounded-full backdrop-blur-[6px]" style={{ background: `${bgDeep}b3` }}>
        {theme.brand.map((l, i) => (
          <div key={l.name} className="flex items-center gap-5">
            {i > 0 && <span className="font-display text-[20px] text-snow/45">×</span>}
            <Logo logo={l} height={64} />
          </div>
        ))}
      </div>

      <div className="absolute left-0 right-0 bottom-0 h-[190px] border-t-4 flex items-stretch" style={{ borderColor: accent, background: `linear-gradient(90deg, ${bgDeep}, ${bg})` }}>
        <div className="flex-none w-[300px] flex items-center justify-center gap-4 px-6 border-r border-snow/15">
          {theme.brand.map((l) => (
            <Logo key={l.name} logo={l} height={150} />
          ))}
        </div>
        <div className="flex-1 flex flex-col justify-center gap-2.5 px-10 min-w-0">
          <ScoreRow name={match.team_a_name || "Team A"} sets={match.team_a_sets} game={match.team_a_game ?? "0"} serving={match.serve === "A"} theme={theme} />
          <ScoreRow name={match.team_b_name || "Team B"} sets={match.team_b_sets} game={match.team_b_game ?? "0"} serving={match.serve === "B"} theme={theme} />
        </div>
        <div className="flex-none w-[340px] border-l border-snow/15 px-8 flex flex-col justify-center gap-1.5">
          <div className="font-sans font-bold text-[15px] tracking-[0.08em] uppercase" style={{ color: theme.colors.accentSoft }}>
            {theme.label}
          </div>
          <div className="font-display font-bold text-[24px] text-snow uppercase leading-tight">{roundLabel(theme, match) ?? match.session_label ?? ""}</div>
          <div className="font-sans font-semibold text-base text-snow/65">{[raceLabel(theme, match), match.set_label].filter(Boolean).join(" · ")}</div>
        </div>
      </div>
    </>
  );
}

/** OBS browser source (1920×1080) for an event with an overlay theme; same live-follow logic as OverlayScoreboard. */
export function ThemedOverlay({
  theme,
  initial,
  matchId,
  eventId,
  courtId,
  preview,
}: {
  theme: OverlayTheme;
  initial: OverlayMatch | null;
  /** `?sample=1`: shown while the followed match has no pairs; any off-air pairs get sample photos. */
  preview?: OverlayMatch | null;
  matchId?: string;
  eventId?: string;
  courtId?: string;
}) {
  const polled = useLiveMatch(initial, matchId, eventId, courtId) as OverlayMatch | null;
  const match = !preview || polled?.is_live ? polled : hasPairs(polled) ? withSamplePhotos(polled!) : preview;
  return (
    <div className="relative w-[1920px] h-[1080px] overflow-hidden font-sans text-snow">
      {match?.is_live ? <ThemedScoreboard match={match} theme={theme} /> : <MatchDayCard match={match} theme={theme} />}
    </div>
  );
}
