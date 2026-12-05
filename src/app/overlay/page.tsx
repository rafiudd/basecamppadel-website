import { createClient } from "@/lib/supabase/server";
import { getEventIdBySlug, getLiveMatch } from "@/lib/queries";
import { attachMatchPlayers, offAirFallback } from "@/lib/compData";
import { OverlayScoreboard } from "@/components/OverlayScoreboard";
import { ThemedOverlay } from "@/components/ThemedOverlay";
import { getOverlayTheme } from "@/lib/overlayThemes";
import { buildSampleMatch, hasPairs, withSamplePhotos } from "@/lib/overlaySample";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ match?: string; event?: string; court?: string; bg?: string; theme?: string; sample?: string }> };

/**
 * OBS browser source — set width 1920, height 1080. One link for the whole event: it shows the
 * "Starting Soon" card on its own whenever nothing is ON AIR, and switches itself to the live
 * scoreboard the moment a match goes live — no separate opening-card scene/link to swap in OBS.
 *   /overlay            follows whichever match is LIVE, else the next scheduled one
 *   /overlay?match=ID   pins a specific match row
 *   /overlay?event=SLUG follows a match of that event that is ON AIR (the latest, if several)
 *   /overlay?event=SLUG&court=ID   follows the ON AIR match on that court (one camera per court)
 *   /overlay?bg=1       dark backdrop for previewing outside OBS
 *   /overlay?theme=KEY  force an overlay theme (src/lib/overlayThemes.ts); otherwise the event's own
 *                       `overlay_theme` (edit-event modal) picks it, and none = the Basecamp overlay
 *   /overlay?sample=1   themed overlay only: sample player cutouts, and the event's first two teams
 *                       when it has no match rows yet — preview only, nothing is saved
 */
export default async function OverlayPage({ searchParams }: Props) {
  const { match: matchId, event, court, bg, theme: themeParam, sample } = await searchParams;
  const eventId = matchId ? undefined : await getEventIdBySlug(event);
  const supabase = await createClient();
  let initial = null;
  if (matchId) {
    const { data } = await supabase.from("matches").select("*").eq("id", matchId).maybeSingle();
    initial = data;
  } else {
    initial = await getLiveMatch(eventId, court);
    // Nothing ON AIR: next scheduled match, else the event's own name/venue/date — same fallback
    // chain useLiveMatch re-runs on the client once it takes over (see its comment for why that
    // duplication matters).
    if (!initial && eventId) initial = await offAirFallback(supabase, eventId, court);
  }
  // Off air: resolve the waiting match's players so the "Starting Soon" card can show who's up next.
  if (initial && !initial.is_live) initial = await attachMatchPlayers(supabase, initial);

  const themeEventId = eventId ?? initial?.event_id;
  const { data: themeEvent } = !themeParam && themeEventId
    ? await supabase.from("events").select("overlay_theme").eq("id", themeEventId).maybeSingle()
    : { data: null };
  const theme = getOverlayTheme(themeParam ?? themeEvent?.overlay_theme);
  if (theme) {
    let preview = null;
    if (sample === "1") {
      preview = !hasPairs(initial) && themeEventId ? await buildSampleMatch(supabase, themeEventId, initial) : initial;
      if (preview) preview = withSamplePhotos(preview);
    }
    return <ThemedOverlay theme={theme} initial={preview ?? initial} preview={preview} matchId={matchId} eventId={eventId} courtId={matchId ? undefined : court} />;
  }

  return <OverlayScoreboard initial={initial} matchId={matchId} eventId={eventId} courtId={matchId ? undefined : court} showBackdrop={bg === "1"} />;
}
