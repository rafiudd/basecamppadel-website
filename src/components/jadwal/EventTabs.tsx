"use client";

import { useEffect, useRef } from "react";

export type TabType = "info" | "match" | "klasemen" | "playoff" | "livestream" | "rekaman";

export const TAB_LABEL: Record<TabType, string> = {
  info: "Info",
  match: "Match",
  klasemen: "Klasemen",
  playoff: "Playoff",
  livestream: "Livestream",
  rekaman: "Rekaman & Analisis",
};

/** Folder tabs on the indigo band: the active tab takes the page colour and opens into the content below. */
export function EventTabs({
  availableTabs,
  activeTab,
  onTabChange,
}: {
  availableTabs: TabType[];
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Keep the active tab in view when the row scrolls on small screens.
  useEffect(() => {
    const container = containerRef.current;
    const activeBtn = container?.querySelector<HTMLButtonElement>(`[data-tab="${activeTab}"]`);
    if (!container || !activeBtn) return;
    const scrollTarget = activeBtn.offsetLeft - container.offsetWidth / 2 + activeBtn.offsetWidth / 2;
    container.scrollTo({ left: Math.max(0, scrollTarget), behavior: "smooth" });
  }, [activeTab]);

  const focusTab = (index: number) => {
    const tab = availableTabs[(index + availableTabs.length) % availableTabs.length];
    onTabChange(tab);
    containerRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`)?.focus();
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label="Bagian event"
      className="flex gap-1.5 items-end overflow-x-auto scrollbar-none"
    >
      {availableTabs.map((tab, i) => {
        const active = activeTab === tab;
        return (
          <button
            key={tab}
            data-tab={tab}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onTabChange(tab)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") focusTab(i + 1);
              else if (e.key === "ArrowLeft") focusTab(i - 1);
              else return;
              e.preventDefault();
            }}
            className={`flex-none rounded-t-xl px-4 md:px-[18px] py-3 font-sans font-semibold text-sm md:text-[15px] border-0 cursor-pointer select-none whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-volt focus-visible:-outline-offset-2 ${
              active ? "bg-snow text-ink" : "bg-transparent text-[#B9B5D6] hover:text-snow hover:bg-snow/8"
            }`}
          >
            {TAB_LABEL[tab]}
            {tab === "rekaman" && <span className="ml-2 px-[7px] py-px rounded-full bg-coral text-ink text-3xs font-bold align-middle">BARU</span>}
          </button>
        );
      })}
    </div>
  );
}
