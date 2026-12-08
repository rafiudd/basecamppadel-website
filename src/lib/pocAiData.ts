import fs from "node:fs";
import path from "node:path";
import type { AiEventSession, AiHub, AiMatchDetail, AiMyMatch, AiPlayerStats } from "@/lib/basecampAi";
import type { EventItem } from "@/lib/events";
import {
  loadAiEventSession,
  loadAiHub,
  loadAiMatch,
  loadAiMyMatches,
  loadAiPlayerStats,
} from "@/lib/server/basecampAiStore";

export type PocAiUiContract = {
  source: "mongodb-dev" | "local-json";
  session: AiEventSession;
  match: AiMatchDetail;
  playerStats: AiPlayerStats;
  hub: AiHub;
  myMatches: AiMyMatch[];
};

export const pocAiEvent: EventItem = {
  id: "poc-event-padel-hubz-c2",
  slug: "poc-basecamp-battle-padel-hubz-c2",
  day: "SAB",
  date: "14",
  month: "NOV",
  year: "2026",
  dateFormatted: "Sabtu, 14 Nov 2026",
  type: "kompetisi",
  status: "finished",
  statusLabel: "Selesai",
  title: "Basecamp Padel Battle At Padel Hubz C2",
  subtitle: "1 Match Terisolasi · Padel Hubz Court 2 (DB DEV + Cloudflare R2)",
  venue: "Padel Hubz",
  court: "Court 2",
  venueFormatted: "Padel Hubz · Court 2",
  time: "Menit 29:50–39:45 (09:55)",
  price: "",
  slots: "4/4 pemain",
  aboutText:
    "Hasil nyata Proof of Concept Basecamp Video Analytics dari 1 match tunggal rekaman YouTube Basecamp Padel (BMZvTDYtdYs) yang disimpan di MongoDB DEV & Cloudflare R2.",
  formatBoxes: [],
  availableTabs: ["info"],
  defaultTab: "info",
};

/** Points every link in an AI contract back at the /ai-demo pages, keeping `query` (e.g. `?source=poc`). */
export function rewriteDemoHrefs(
  contract: Omit<PocAiUiContract, "source">,
  query = "?source=poc",
): Omit<PocAiUiContract, "source"> {
  const event = `/ai-demo${query}`;
  const match = `/ai-demo/match${query}`;
  return {
    session: {
      ...contract.session,
      matches: contract.session.matches.map((m) => ({ ...m, href: match })),
    },
    match: {
      ...contract.match,
      event: { ...contract.match.event, href: event },
    },
    playerStats: {
      ...contract.playerStats,
      form: contract.playerStats.form.map((f) => ({ ...f, href: match })),
      clips: contract.playerStats.clips.map((c) => ({ ...c, href: match })),
      clipsHref: match,
    },
    hub: {
      ...contract.hub,
      sessions: contract.hub.sessions.map((s) => ({ ...s, href: event })),
      clips: contract.hub.clips.map((c) => ({ ...c, href: match })),
    },
    myMatches: contract.myMatches.map((m) => ({ ...m, href: match })),
  };
}

/**
 * Loads PoC analytics primarily from MongoDB `DEV` (`ai_sessions`, `ai_matches`, `ai_player_stats`)
 * with Cloudflare R2 video URLs; falls back cleanly to `src/data/poc-ai-result.json` if DB is unreachable.
 */
export async function getPocAiPayload(): Promise<PocAiUiContract | null> {
  try {
    const [session, match, playerStats, hub, myMatches] = await Promise.all([
      loadAiEventSession("poc-event-padel-hubz-c2", "dev"),
      loadAiMatch("poc-M1", { target: "dev", includeFeaturedMe: true }),
      loadAiPlayerStats("demo-player", { target: "dev", fallbackFeatured: true }),
      loadAiHub("dev"),
      loadAiMyMatches("demo-player", { target: "dev", fallbackFeatured: true }),
    ]);

    if (session && match && playerStats && hub) {
      return {
        source: "mongodb-dev",
        ...rewriteDemoHrefs({ session, match, playerStats, hub, myMatches }),
      };
    }
  } catch {
    // Fall through to local JSON snapshot
  }

  try {
    const filePath = path.join(process.cwd(), "src", "data", "poc-ai-result.json");
    if (!fs.existsSync(filePath)) return null;
    const raw = JSON.parse(fs.readFileSync(filePath, "utf-8")) as {
      uiContract: Omit<PocAiUiContract, "source">;
    };
    return {
      source: "local-json",
      ...rewriteDemoHrefs(raw.uiContract),
    };
  } catch {
    return null;
  }
}
