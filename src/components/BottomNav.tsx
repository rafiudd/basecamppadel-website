"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BASECAMP_AI_HREF } from "@/lib/config";

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
      {children}
    </svg>
  );
}

const CalendarIcon = () => (
  <Icon>
    <rect x="4" y="5" width="16" height="15" rx="2.5" />
    <line x1="4" y1="10" x2="20" y2="10" />
    <line x1="8" y1="3" x2="8" y2="7" />
    <line x1="16" y1="3" x2="16" y2="7" />
  </Icon>
);
const TrophyIcon = () => (
  <Icon>
    <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
    <path d="M16 5h3v2a3 3 0 0 1-3 3" />
    <path d="M8 5H5v2a3 3 0 0 0 3 3" />
    <line x1="12" y1="13" x2="12" y2="17" />
    <path d="M8 20h8l-1-3H9z" />
  </Icon>
);
const ShieldIcon = () => (
  <Icon>
    <path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6z" />
  </Icon>
);

const AcademicCapIcon = () => (
  <Icon>
    <path d="M2 9l10-5 10 5-10 5z" />
    <path d="M6 11v5c0 1.6 2.7 3 6 3s6-1.4 6-3v-5" />
    <line x1="22" y1="9" x2="22" y2="14" />
  </Icon>
);

const SparkIcon = () => (
  <Icon>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
    <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
  </Icon>
);

/**
 * Mirrors the desktop nav (Jadwal ▾ · Basecamp AI · Leaderboard) in five slots. The v3 design has no
 * mobile screens, so this is a translation: "Jadwal" opens the combined agenda (Event lives inside it),
 * Liga and Kelas keep their own tabs, Coach moved to the footer and the homepage.
 */
const LINKS = [
  { href: "/agenda", label: "Jadwal", icon: CalendarIcon, match: ["/agenda", "/jadwal"] },
  { href: "/liga", label: "Liga", icon: ShieldIcon, match: ["/liga"] },
  { href: BASECAMP_AI_HREF, label: "Basecamp AI", icon: SparkIcon, match: [BASECAMP_AI_HREF] },
  { href: "/kelas", label: "Kelas", icon: AcademicCapIcon, match: ["/kelas"] },
  { href: "/leaderboard", label: "Leaderboard", icon: TrophyIcon, match: ["/leaderboard"] },
];

/** Phone tab bar, fixed to the bottom (hidden from md up, where the top nav's links show instead). */
export function BottomNav() {
  const pathname = usePathname();
  // "/" only matches exactly (the Basecamp AI fallback is the homepage), everything else by prefix.
  const isActive = (match: string[]) => match.some((m) => (m === "/" ? pathname === "/" : pathname.startsWith(m)));

  return (
    <nav
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-ink border-t border-snow/10 flex items-stretch"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {LINKS.map((l) => {
        const on = isActive(l.match);
        const Ico = l.icon;
        return (
          <Link
            key={l.label}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-1 py-2.5 px-2 no-underline transition-colors active:scale-95 ${
              on ? "text-coral" : "text-snow/60 hover:text-snow/80"
            }`}
          >
            <Ico />
            <span className={`w-full text-2xs text-center truncate ${on ? "font-bold" : "font-medium"}`}>
              {l.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
