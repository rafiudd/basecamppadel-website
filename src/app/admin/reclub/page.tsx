import { createClient } from "@/lib/supabase/server";
import { RECLUB_CLUB_SLUG } from "@/lib/server/reclub";
import {
  buildReclubPlayerProfiles,
  computeReclubStats,
  findSimilarReclubMatches,
  type ArchivedParticipantInput,
  type WebPlayerCandidate,
} from "@/lib/reclubArchive";
import { ReclubPlayersClient } from "@/components/admin/reclub/ReclubPlayersClient";

export const metadata = { title: "Pemain Reclub — Admin Basecamp Padel" };

export default async function AdminReclubPage() {
  const supabase = await createClient();
  const todayYmd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

  const [
    { data: meets },
    { data: participants },
    { data: players },
    { data: dismissals },
  ] = await Promise.all([
    supabase.from("reclub_meets").select("code, last_synced_at"),
    supabase
      .from("reclub_meet_participants")
      .select("meet_code, meet_date, meet_time, meet_name, venue_name, reclub_user_id, name, username, gender, image_url, status"),
    supabase.from("players").select("id, name, gender, reclub_user_id, photo_url, points, wins, losses"),
    supabase.from("reclub_match_dismissals").select("reclub_user_id, player_id"),
  ]);

  const meetList = meets ?? [];
  let lastSyncedAt: string | null = null;
  for (const m of meetList) {
    if (m.last_synced_at && (!lastSyncedAt || m.last_synced_at > lastSyncedAt)) {
      lastSyncedAt = m.last_synced_at;
    }
  }

  const archivedRows = (participants ?? []) as ArchivedParticipantInput[];
  const webPlayers = (players ?? []) as WebPlayerCandidate[];
  const dismissalRows = dismissals ?? [];

  const profiles = buildReclubPlayerProfiles(archivedRows, todayYmd);
  const similarPairs = findSimilarReclubMatches(profiles, webPlayers, dismissalRows);
  const stats = computeReclubStats(profiles, webPlayers, similarPairs, todayYmd);

  return (
    <ReclubPlayersClient
      clubSlug={RECLUB_CLUB_SLUG}
      meetsCount={meetList.length}
      lastSyncedAt={lastSyncedAt}
      stats={stats}
      profiles={profiles}
      players={webPlayers}
      similarPairs={similarPairs}
    />
  );
}
