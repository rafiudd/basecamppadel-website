"use client";

import type { Match } from "@/lib/database.types";
import { usePolledLiveMatches } from "@/lib/useLiveMatch";
import { YOUTUBE_URL } from "@/lib/config";

const setsText = (sets: number[] | null | undefined) => (sets?.length ? sets.join("-") : "0");

/** Yellow "LIVE" bar under the hero: the first live match, polled. Renders nothing when no match is live. */
export function LiveStrip({ initial }: { initial: Match[] }) {
  const live = usePolledLiveMatches(initial);
  const m = live[0];
  if (!m) return null;

  return (
    <section aria-label="Live sekarang" className="bg-volt text-ink">
      {/* Mobile: LIVE + button on top, the two teams stacked below with scores right-aligned.
          md+: one row — LIVE · team A · vs · team B · button. */}
      <div className="max-w-[1280px] mx-auto px-6 md:px-10 py-4 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 md:flex md:gap-x-7">
        <span className="flex items-center gap-2 text-caption font-bold tracking-[0.1em]">
          <span className="w-[9px] h-[9px] rounded-full bg-[#C2381E] animate-livepulse" />
          LIVE{live.length > 1 ? ` · ${live.length} MATCH` : ""}
        </span>
        <a
          href={m.stream_url || YOUTUBE_URL}
          target="_blank"
          rel="noopener"
          className="h-9 px-4 text-sm md:h-[42px] md:px-5 md:text-base md:order-last md:ml-auto rounded-full bg-ink text-snow font-semibold flex items-center no-underline hover:bg-indigo"
        >
          Tonton Live
        </a>
        <div className="col-span-2 flex flex-col gap-1.5 md:flex-row md:items-center md:gap-7">
          <TeamLine name={m.team_a_name || "Tim A"} sets={m.team_a_sets} game={m.team_a_game} />
          <span className="hidden md:inline text-ink/70">vs</span>
          <TeamLine name={m.team_b_name || "Tim B"} sets={m.team_b_sets} game={m.team_b_game} />
        </div>
      </div>
    </section>
  );
}

function TeamLine({ name, sets, game }: { name: string; sets: number[] | null | undefined; game: Match["team_a_game"] }) {
  return (
    <span className="flex items-baseline justify-between gap-3 min-w-0 md:justify-start md:gap-2">
      <span className="font-semibold truncate min-w-0">{name}</span>
      <span className="font-semibold tabular-nums shrink-0">
        {setsText(sets)} · {game}
      </span>
    </span>
  );
}
