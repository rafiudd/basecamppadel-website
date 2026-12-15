"use client";

import Link from "next/link";
import { useState } from "react";
import { WHATSAPP_URL } from "@/lib/config";
import { formatRupiah } from "@/lib/format";
import { ratingChipClass, type AiEventSession, type AiSessionPlayer } from "@/lib/basecampAi";

const lockIcon = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" role="img" aria-label="Terkunci" className="ml-auto flex-none text-ink/60">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

/** The horizontal court with the four players as tappable badges. */
function Court({ players, picked, onPick }: { players: AiSessionPlayer[]; picked: string | null; onPick: (id: string) => void }) {
  return (
    <div className="relative flex-[3_1_360px] min-w-0 aspect-[2/1] rounded-[14px] bg-[#2D5BD7] border-[3px] border-snow box-border">
      <span aria-hidden className="absolute inset-y-0 left-1/2 w-1 -ml-0.5 bg-snow" />
      <span aria-hidden className="absolute inset-y-0 left-[15%] w-0.5 bg-snow/80" />
      <span aria-hidden className="absolute inset-y-0 left-[85%] w-0.5 bg-snow/80" />
      <span aria-hidden className="absolute left-[15%] right-[15%] top-1/2 h-0.5 bg-snow/80" />
      <span className="absolute left-2.5 top-2 text-3xs md:text-[11px] font-bold text-volt">TIM A</span>
      <span className="absolute right-2.5 top-2 text-3xs md:text-[11px] font-bold text-snow">TIM B</span>
      {players.map((p) => {
        const on = picked === p.id;
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            aria-label={`Pilih ${p.name}`}
            onClick={() => onPick(p.id)}
            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5 bg-transparent border-0 p-1 text-snow cursor-pointer"
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
          >
            <span
              className={`w-9 h-9 md:w-[46px] md:h-[46px] rounded-full bg-ink border-[3px] flex items-center justify-center font-display font-bold text-sm md:text-lg transition-shadow ${
                p.team === "A" ? "border-volt" : "border-coral"
              } ${on ? "shadow-[0_0_0_6px_rgba(255,212,59,0.45)]" : ""}`}
            >
              {p.name.charAt(0).toUpperCase()}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-ink text-3xs md:text-[11px] font-semibold whitespace-nowrap">{p.name}</span>
          </button>
        );
      })}
    </div>
  );
}

function PlayerPreview({ player, price, waHref }: { player: AiSessionPlayer | null; price: number | null; waHref: string }) {
  if (!player) {
    return (
      <div className="flex-1 min-h-[200px] md:min-h-[240px] flex flex-col items-center justify-center text-center gap-2 text-ink/65 leading-prose">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#FF5A3C" strokeWidth="2" aria-hidden="true">
          <path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z" />
          <circle cx="12" cy="9" r="2.5" />
        </svg>
        Pilih pemain di lapangan
        <br />
        buat lihat preview momennya.
      </div>
    );
  }
  const more = player.totalClips - player.moments.length;
  return (
    <>
      <div className="flex items-center gap-3">
        <span className={`w-[50px] h-[50px] flex-none rounded-[14px] flex items-center justify-center font-display font-bold text-[19px] text-ink ${ratingChipClass(player.rating)}`}>
          {player.rating.toFixed(1)}
        </span>
        <div className="min-w-0">
          <div className="font-display font-bold text-lg truncate">{player.name}</div>
          <div className="text-caption text-ink/65">
            Tim {player.team} · {player.position}
            {player.tag ? ` · ${player.tag}` : ""}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs text-ink/65">
        {[
          ["Winners", player.winners],
          [
            player.shotAccuracyPct !== undefined ? "Accuracy" : "Pukulan",
            player.shotAccuracyPct !== undefined ? `${player.shotAccuracyPct}%` : player.shots,
          ],
          ["Lari", `${player.distanceM} m`],
        ].map(([label, v]) => (
          <div key={label} className="p-2.5 rounded-[10px] bg-white border border-[#ECE6DC]">
            {label}
            <b className="block text-lg text-ink">{v}</b>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1.5 text-sm">
        {player.moments.map((m) => (
          <div key={`${m.time}-${m.label}`} className="flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] bg-white border border-[#ECE6DC]">
            <span className="text-xs text-ink/65">{m.time}</span>
            {m.label}
            {lockIcon}
          </div>
        ))}
        {more > 0 && <div className="px-3 py-1 text-caption text-ink/65">+ {more} klip lainnya</div>}
      </div>
      <a
        href={waHref}
        target="_blank"
        rel="noopener"
        className="h-[50px] rounded-full bg-coral text-ink font-bold flex items-center justify-center no-underline hover:brightness-105"
      >
        Ini aku · Buka{price !== null ? ` ${formatRupiah(price)}` : " rekaman"}
      </a>
      <div className="text-xs text-ink/65 text-center">Pembayaran dibantu admin lewat WhatsApp</div>
    </>
  );
}

/**
 * "Rekaman & Analisis" (v3 Event design): pick a match, find yourself on court, preview your moments,
 * unlock the recording. `session` null = this event has no recording → empty state.
 * Payment has no QRIS backend yet, so unlock buttons hand over to WhatsApp.
 */
export function RecordingTab({ session, whatsappUrl }: { session: AiEventSession | null; whatsappUrl?: string | null }) {
  const [matchIdx, setMatchIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const waHref = whatsappUrl || WHATSAPP_URL;

  if (!session || session.matches.length === 0) {
    return (
      <div className="p-6 rounded-panel border border-dashed border-ink/20 flex flex-col items-start gap-2 text-ink">
        <div className="font-display font-bold text-lg">Event ini belum punya rekaman</div>
        <p className="m-0 text-sm text-ink/65 leading-prose max-w-[560px]">
          Rekaman dan analisis Basecamp AI muncul di sini setelah match di court partner selesai diproses.
        </p>
      </div>
    );
  }

  const match = session.matches[Math.min(matchIdx, session.matches.length - 1)];
  const player = match.players.find((p) => p.id === picked) ?? null;
  const gameLabel = `MATCH ${matchIdx + 1}`;

  return (
    <div className="flex flex-col gap-6 text-ink">
      <div className="flex flex-wrap items-center justify-between gap-3.5">
        <div>
          <h2 className="m-0 font-display font-bold text-title md:text-[26px]">Rekaman sesi ini</h2>
          <p className="m-0 mt-1 text-ink/65">Direkam otomatis Basecamp Live · dianalisis Basecamp AI</p>
        </div>
        <div role="tablist" aria-label="Match di sesi" className="flex gap-1.5 overflow-x-auto scrollbar-none">
          {session.matches.map((m, i) => {
            const on = i === matchIdx;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setMatchIdx(i);
                  setPicked(null);
                }}
                className={`flex-none flex flex-col items-center justify-center min-w-[60px] min-h-[50px] rounded-[14px] border cursor-pointer ${
                  on ? "bg-indigo text-snow border-indigo" : "bg-white text-ink border-[#DCD5C9] hover:border-ink/40"
                }`}
              >
                <span className="text-3xs md:text-[11px] font-semibold opacity-80">{m.label}</span>
                <span className="font-display font-bold">{m.score}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-6 items-start">
        <section aria-label="Temukan dirimu" className="flex-[999_1_560px] min-w-0 rounded-[20px] bg-indigo text-snow p-5 md:p-[26px] flex flex-col gap-[18px]">
          <div>
            <div className="text-xs font-bold tracking-[0.12em] text-volt">{gameLabel}</div>
            <h3 className="mt-1.5 mb-1 font-display font-bold text-2xl md:text-[28px]">Temukan dirimu, tonton match-mu</h3>
            <p className="m-0 text-[#B9B5D6]">Tap posisi kamu waktu mulai main. Kamu bakal dapet klip, rating, heatmap, dan statistikmu sendiri.</p>
          </div>
          <div className="flex flex-wrap gap-[18px]">
            <Court players={match.players} picked={picked} onPick={setPicked} />
            <div className="flex-[2_1_260px] min-w-0 rounded-[14px] bg-snow text-ink p-[18px] flex flex-col gap-3">
              <PlayerPreview player={player} price={session.pricePerPlayer} waHref={waHref} />
            </div>
          </div>
        </section>

        <aside className="flex-[1_1_320px] min-w-0 md:max-w-[400px] flex flex-col gap-4">
          <div className="rounded-[20px] bg-[#131519] text-snow border border-white/8 p-5 flex flex-col gap-3.5">
            <div className="text-xs font-bold tracking-[0.12em] text-[#9CA3AF]">FULL TIME · {gameLabel}</div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">Team A</span>
              <span className="font-display font-bold text-[34px] text-[#22C55E] tabular-nums">{match.score}</span>
              <span className="font-semibold text-white">Team B</span>
            </div>
            {match.compare.length > 0 && (
              <div className="flex flex-col gap-3 text-sm">
                {match.compare.map((c) => {
                  const lowerBetter = c.label.toLowerCase().includes("error");
                  const aBetter = lowerBetter ? c.a <= c.b : c.a >= c.b;
                  const isPct = c.label.includes("(%)");
                  const cleanLabel = c.label.replace(" (%)", "");
                  return (
                    <div key={c.label}>
                      <div className="flex justify-between text-xs">
                        <b className="tabular-nums text-white">{isPct ? `${c.a}%` : c.a}</b>
                        <span className="text-[#9CA3AF]">{cleanLabel}</span>
                        <b className="tabular-nums text-white">{isPct ? `${c.b}%` : c.b}</b>
                      </div>
                      <div className="flex gap-1.5 mt-1.5">
                        <span className={`h-[5px] rounded-full ${aBetter ? "bg-[#1DB954]" : "bg-[#475569]"}`} style={{ flex: Math.max(c.a, 0.02) }} />
                        <span className={`h-[5px] rounded-full ${!aBetter ? "bg-[#1DB954]" : "bg-[#475569]"}`} style={{ flex: Math.max(c.b, 0.02) }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {match.href && (
              <Link href={match.href} className="font-semibold text-[#22C55E] no-underline hover:underline text-sm">
                Lihat match summary lengkap →
              </Link>
            )}
          </div>

          <div className="rounded-[20px] bg-ink text-snow p-5 flex flex-col gap-2.5">
            <div className="font-display font-bold text-lg">Buka semua video sesi</div>
            <p className="m-0 text-sm text-[#B9B5D6] leading-prose">
              {session.matches.length} match, semua highlight, dan statistik tiap pemain. Sekali bayar buat satu grup.
            </p>
            {session.pricePerSession !== null && <div className="font-display font-bold text-2xl">{formatRupiah(session.pricePerSession)}</div>}
            <a
              href={waHref}
              target="_blank"
              rel="noopener"
              className="h-12 rounded-full bg-volt text-ink font-bold flex items-center justify-center no-underline hover:brightness-95"
            >
              Buka lewat WhatsApp
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
}
