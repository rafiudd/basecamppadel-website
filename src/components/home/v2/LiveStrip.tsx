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
      <div className="max-w-[1280px] mx-auto px-6 md:px-10 py-4 flex flex-wrap items-center gap-x-7 gap-y-3">
        <span className="flex items-center gap-2 text-caption font-bold tracking-[0.1em]">
          <span className="w-[9px] h-[9px] rounded-full bg-[#C2381E] animate-livepulse" />
          LIVE{live.length > 1 ? ` · ${live.length} MATCH` : ""}
        </span>
        <span className="font-semibold">
          {m.team_a_name || "Tim A"} {setsText(m.team_a_sets)} · {m.team_a_game}
        </span>
        <span className="text-ink/70">vs</span>
        <span className="font-semibold">
          {m.team_b_name || "Tim B"} {setsText(m.team_b_sets)} · {m.team_b_game}
        </span>
        <a
          href={m.stream_url || YOUTUBE_URL}
          target="_blank"
          rel="noopener"
          className="ml-auto h-[42px] px-5 rounded-full bg-ink text-snow font-semibold flex items-center no-underline hover:bg-indigo"
        >
          Tonton Live
        </a>
      </div>
    </section>
  );
}
