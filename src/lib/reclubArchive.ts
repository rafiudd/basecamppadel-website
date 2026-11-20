/**
 * Pure aggregation & deduplication helpers for archived Reclub meets & participants
 * (no server/DB imports, unit-tested with `npm test`).
 */

import { normalizeName, similarPlayers } from "./reclub.ts";

export type ArchivedParticipantInput = {
  meet_code: string;
  meet_date: string;
  meet_time: string;
  meet_name: string;
  venue_name: string;
  reclub_user_id: number;
  name: string;
  username: string;
  gender: "M" | "F" | null;
  image_url: string | null;
  status: string;
};

export type ReclubPlayerSummary = {
  reclubUserId: number;
  name: string;
  username: string;
  gender: "M" | "F" | null;
  imageUrl: string | null;
  firstMeetDate: string;
  lastMeetDate: string;
  lastMeetName: string;
  lastVenueName: string;
  meetCount: number;
  daysSinceLast: number;
  returnedWithin30Days: boolean;
};

export type WebPlayerCandidate = {
  id: string;
  name: string;
  gender: "M" | "F";
  reclub_user_id?: number | null;
  photo_url?: string | null;
  points?: number;
  wins?: number;
  losses?: number;
};

export type ReclubSimilarPair = {
  reclub: ReclubPlayerSummary;
  player: WebPlayerCandidate;
  score: number;
};

const MS_PER_DAY = 86_400_000;

/** Whole days from `fromYmd` to `toYmd` (YYYY-MM-DD). */
export function daysBetweenDates(fromYmd: string, toYmd: string): number {
  const a = Date.parse(`${fromYmd}T00:00:00Z`);
  const b = Date.parse(`${toYmd}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / MS_PER_DAY);
}

/**
 * Aggregates archived `reclub_meet_participants` rows into one summary per unique `reclub_user_id`
 * (only counting `confirmed` participations for attendance metrics).
 */
export function buildReclubPlayerProfiles(
  rows: ArchivedParticipantInput[],
  todayYmd: string,
): ReclubPlayerSummary[] {
  const byUser = new Map<number, ArchivedParticipantInput[]>();
  for (const r of rows) {
    if (r.status !== "confirmed") continue;
    const list = byUser.get(r.reclub_user_id);
    if (list) list.push(r);
    else byUser.set(r.reclub_user_id, [r]);
  }

  const out: ReclubPlayerSummary[] = [];
  for (const [reclubUserId, userRows] of byUser) {
    const sorted = [...userRows].sort((a, b) =>
      a.meet_date.localeCompare(b.meet_date) || a.meet_time.localeCompare(b.meet_time),
    );
    const uniqueMeets = new Map<string, ArchivedParticipantInput>();
    for (const r of sorted) {
      uniqueMeets.set(r.meet_code, r);
    }
    const meetList = [...uniqueMeets.values()];
    const first = meetList[0];
    const last = meetList[meetList.length - 1];

    // Pick newest non-empty metadata across rows
    let name = last.name;
    let username = last.username;
    let gender: "M" | "F" | null = null;
    let imageUrl: string | null = null;
    for (let i = sorted.length - 1; i >= 0; i--) {
      const r = sorted[i];
      if (!name && r.name) name = r.name;
      if (!username && r.username) username = r.username;
      if (!gender && r.gender) gender = r.gender;
      if (!imageUrl && r.image_url) imageUrl = r.image_url;
    }

    const returnedWithin30Days =
      meetList.length >= 2 && daysBetweenDates(first.meet_date, meetList[1].meet_date) <= 30;

    out.push({
      reclubUserId,
      name: name || `Reclub #${reclubUserId}`,
      username,
      gender,
      imageUrl,
      firstMeetDate: first.meet_date,
      lastMeetDate: last.meet_date,
      lastMeetName: last.venue_name ? `${last.meet_name} · ${last.venue_name}` : last.meet_name,
      lastVenueName: last.venue_name,
      meetCount: meetList.length,
      daysSinceLast: Math.max(0, daysBetweenDates(last.meet_date, todayYmd)),
      returnedWithin30Days,
    });
  }

  return out.sort((a, b) => b.lastMeetDate.localeCompare(a.lastMeetDate) || b.meetCount - a.meetCount);
}

/**
 * Computes summary stats for the "Pemain Reclub" dashboard cards.
 */
export function computeReclubStats(
  reclubProfiles: ReclubPlayerSummary[],
  players: WebPlayerCandidate[],
  similarPairs: ReclubSimilarPair[],
  todayYmd: string,
) {
  const linkedIds = new Set(
    players.filter((p) => p.reclub_user_id != null).map((p) => p.reclub_user_id as number),
  );
  const similarReclubIds = new Set(similarPairs.map((s) => s.reclub.reclubUserId));

  const totalUnique = reclubProfiles.length;
  const linkedCount = reclubProfiles.filter((r) => linkedIds.has(r.reclubUserId)).length;
  const linkedPct = totalUnique > 0 ? Math.round((linkedCount / totalUnique) * 100) : 0;
  const newNotInWebCount = reclubProfiles.filter(
    (r) => !linkedIds.has(r.reclubUserId) && !similarReclubIds.has(r.reclubUserId),
  ).length;

  // Retention <= 30 days: among players whose first meet was >= 30 days ago (or all if archive is < 30d old)
  const cohort = reclubProfiles.filter((r) => daysBetweenDates(r.firstMeetDate, todayYmd) >= 30);
  const retentionPool = cohort.length > 0 ? cohort : reclubProfiles;
  const returnedCount = retentionPool.filter((r) => r.returnedWithin30Days).length;
  const retention30Pct = retentionPool.length > 0 ? Math.round((returnedCount / retentionPool.length) * 100) : 0;

  return {
    totalUnique,
    linkedCount,
    linkedPct,
    newNotInWebCount,
    retention30Pct,
  };
}

/**
 * Finds unlinked Reclub players whose name/username resembles an unlinked web player,
 * excluding pairs explicitly marked "Beda orang" in `dismissals`.
 */
export function findSimilarReclubMatches(
  reclubProfiles: ReclubPlayerSummary[],
  players: WebPlayerCandidate[],
  dismissals: { reclub_user_id: number; player_id: string }[],
): ReclubSimilarPair[] {
  const linkedReclubIds = new Set(
    players.filter((p) => p.reclub_user_id != null).map((p) => p.reclub_user_id as number),
  );
  const unlinkedPlayers = players.filter((p) => p.reclub_user_id == null);
  const dismissed = new Set(dismissals.map((d) => `${d.reclub_user_id}:${d.player_id}`));

  const pairs: ReclubSimilarPair[] = [];
  for (const r of reclubProfiles) {
    if (linkedReclubIds.has(r.reclubUserId)) continue;
    const cleanUser = r.username.replace(/[-_]\d+$/, "");
    const candidates = similarPlayers([r.name, cleanUser].filter(Boolean), unlinkedPlayers, 5)
      .filter((p) => !dismissed.has(`${r.reclubUserId}:${p.id}`));

    if (candidates.length === 0) continue;
    const best = candidates[0];
    const rKey = normalizeName(r.name);
    const pKey = normalizeName(best.name);
    const score = rKey === pKey ? 3 : ` ${pKey} `.includes(` ${rKey} `) || ` ${rKey} `.includes(` ${pKey} `) ? 2 : 1;
    pairs.push({ reclub: r, player: best, score });
  }

  return pairs.sort((a, b) => b.score - a.score || b.reclub.meetCount - a.reclub.meetCount);
}
