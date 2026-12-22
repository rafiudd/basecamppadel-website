"use client";

import { useEffect, useState } from "react";
import { EventHeader } from "@/components/jadwal/EventHeader";
import { LiveBanner } from "@/components/jadwal/LiveBanner";
import { EventTabs, TAB_LABEL, type TabType } from "@/components/jadwal/EventTabs";
import { InfoTab } from "@/components/jadwal/InfoTab";
import { MatchTab } from "@/components/jadwal/MatchTab";
import { KlasemenTab } from "@/components/jadwal/KlasemenTab";
import { PlayoffBracket } from "@/components/jadwal/PlayoffBracket";
import { LivestreamTab } from "@/components/jadwal/LivestreamTab";
import { RecordingTab } from "@/components/jadwal/RecordingTab";
import { BASECAMP_AI_LIVE } from "@/lib/config";
import type { AiEventSession } from "@/lib/basecampAi";
import type { EventItem, EventMatchesData } from "@/lib/events";

export function EventDetailClient({
  event,
  matches,
  queryTab,
  aiSession = null,
  showRecording = BASECAMP_AI_LIVE,
}: {
  event: EventItem;
  matches: EventMatchesData | null;
  queryTab?: TabType | null;
  /** Basecamp AI recordings (getAiEventSession); the tab shows only while BASECAMP_AI_LIVE. */
  aiSession?: AiEventSession | null;
  /** The "Rekaman & Analisis" tab; follows BASECAMP_AI_LIVE, forced on by /ai-demo. */
  showRecording?: boolean;
}) {
  const tabs: TabType[] = showRecording ? [...event.availableTabs, "rekaman"] : event.availableTabs;
  const [activeTab, setActiveTab] = useState<TabType>(
    queryTab && tabs.includes(queryTab) ? queryTab : event.defaultTab,
  );

  // ?tab= deep links are read after mount, not with useSearchParams: that would make the whole page
  // client-render only, so the ISR/server HTML would lose the event content.
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab") as TabType | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL after hydration
    if (tab && (event.availableTabs as TabType[]).concat(showRecording ? ["rekaman"] : []).includes(tab)) setActiveTab(tab);
  }, [event.availableTabs, showRecording]);

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState(null, "", url.toString());
    }
  };

  return (
    <>
      <EventHeader event={event} />

      {/* Folder tabs: the bottom edge of the indigo band, sticky under the nav so they stay reachable on long lists. */}
      <div className="sticky top-[calc(56px+env(safe-area-inset-top,0px))] md:top-[88px] z-20 bg-indigo px-6 md:px-12 pt-2">
        <div className="w-full max-w-[1440px] mx-auto">
          <EventTabs availableTabs={tabs} activeTab={activeTab} onTabChange={handleTabChange} />
        </div>
      </div>

      <section role="tabpanel" aria-label={TAB_LABEL[activeTab]} className="bg-snow px-6 md:px-12 pt-6 md:pt-8 pb-[72px]">
        <div className="w-full max-w-[1440px] mx-auto flex flex-col gap-6">
          <LiveBanner event={event} />

          {activeTab === "rekaman" && <RecordingTab session={aiSession} whatsappUrl={event.whatsapp_url} />}

          {/* TAB 1: INFO */}
          {activeTab === "info" && <InfoTab event={event} />}

          {/* TAB: LIVESTREAM */}
          {activeTab === "livestream" && <LivestreamTab event={event} />}

          {/* TAB 2: MATCH */}
          {activeTab === "match" && (
            <MatchTab event={event} matches={matches} />
          )}

          {/* TAB 3: KLASEMEN */}
          {activeTab === "klasemen" && (
            <KlasemenTab event={event} matches={matches} />
          )}

          {/* TAB 4: PLAYOFF */}
          {activeTab === "playoff" && (
            <PlayoffBracket event={event} matches={matches} />
          )}
        </div>
      </section>
    </>
  );
}
