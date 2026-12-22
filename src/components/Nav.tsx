"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MountainMark } from "./Logo";
import { BASECAMP_AI_HREF } from "@/lib/config";
import { Avatar } from "./ui/Avatar";
import { useAccountChip } from "./account/useAccountChip";
import { BPS } from "@/content/bps2027";
import { bpsSeasonActive, openEdition } from "@/lib/bps";

function MenuIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function TrophyGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0Z" />
      <path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" />
    </svg>
  );
}

/** The "Jadwal" dropdown: everything you can sign up for. */
const SCHEDULE_LINKS = [
  {
    href: "/jadwal",
    label: "Event",
    desc: "Mabar & kompetisi tiap minggu",
    icon: (
      <MenuIcon>
        <rect x="4" y="5" width="16" height="15" rx="2.5" />
        <path d="M4 10h16M8 3v4M16 3v4" />
      </MenuIcon>
    ),
  },
  {
    href: "/liga",
    label: "Liga",
    desc: "Klasemen, fase grup, sampai final",
    icon: (
      <MenuIcon>
        <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0Z" />
        <path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" />
      </MenuIcon>
    ),
  },
  {
    href: "/kelas",
    label: "Kelas",
    desc: "Belajar bareng coach, per level",
    icon: (
      <MenuIcon>
        <path d="M2 9l10-5 10 5-10 5z" />
        <path d="M6 11v5c0 1.6 2.7 3 6 3s6-1.4 6-3v-5" />
      </MenuIcon>
    ),
  },
];

const pillBase = "flex items-center gap-1.5 no-underline rounded-full px-[18px] py-2.5 font-sans font-semibold text-sm transition-colors";
const pillState = (on: boolean) => (on ? "bg-snow text-ink" : "bg-transparent text-snow hover:bg-snow/8");

function ScheduleMenu({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const active = pathname.startsWith("/agenda") || SCHEDULE_LINKS.some((l) => pathname.startsWith(l.href));

  // Close on outside click and Escape (focus back on the toggle).
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={wrapRef}
      className="relative"
      onBlur={(e) => {
        // Tabbing out of the panel closes it.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="nav-jadwal-menu"
        onClick={() => setOpen((v) => !v)}
        className={`${pillBase} ${pillState(active || open)} border-0`}
      >
        Jadwal
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          id="nav-jadwal-menu"
          className="absolute top-[calc(100%+10px)] left-0 z-40 w-[300px] p-2 rounded-2xl bg-snow shadow-pop flex flex-col gap-0.5"
        >
          {SCHEDULE_LINKS.map((l) => {
            const on = pathname.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={on ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`flex gap-3 items-start p-3 rounded-xl no-underline text-ink transition-colors ${on ? "bg-ink/6" : "hover:bg-ink/5"}`}
              >
                <span className="w-9 h-9 flex-none rounded-tile bg-[#F1ECE3] text-indigo flex items-center justify-center">{l.icon}</span>
                <span className="min-w-0">
                  <span className="block font-semibold text-input">{l.label}</span>
                  <span className="block text-caption text-ink/65 mt-0.5">{l.desc}</span>
                </span>
              </Link>
            );
          })}
          <Link
            href="/agenda"
            aria-current={pathname.startsWith("/agenda") ? "page" : undefined}
            onClick={() => setOpen(false)}
            className="mt-1 p-3 border-t border-ink/8 text-sm font-semibold text-[#C2381E] no-underline hover:underline"
          >
            Lihat semua jadwal →
          </Link>
        </div>
      )}
    </div>
  );
}

export function Nav() {
  const pathname = usePathname();
  const account = useAccountChip();
  const aiActive = BASECAMP_AI_HREF === "/" ? pathname === "/" : pathname.startsWith(BASECAMP_AI_HREF);
  // BPS link shows for the whole season; the "Daftar Series" button only while an edition takes sign-ups.
  const bpsOn = bpsSeasonActive();
  const bpsOpen = Boolean(openEdition());
  const bpsActive = pathname.startsWith(BPS.path);

  return (
    <>
      {/* Desktop Nav */}
      <nav className="hidden md:flex sticky top-0 z-30 items-center gap-4 px-6 md:px-12 h-[88px] bg-ink border-b border-snow/10">
        <Link href="/" aria-label="Basecamp Padel, ke Home" className="flex items-center gap-3.5 no-underline">
          <MountainMark size={34} />
          <div className="font-display font-bold text-[18px] leading-[1.1] text-snow">
            BASECAMP
            <br />
            <span className="text-coral">PADEL</span>
          </div>
        </Link>

        <div className="ml-auto flex items-center gap-1">
          <ScheduleMenu pathname={pathname} />
          <Link
            href={BASECAMP_AI_HREF}
            aria-current={aiActive ? "page" : undefined}
            className={`${pillBase} ${pillState(aiActive)}`}
          >
            Basecamp AI
            <span className="px-1.5 py-px rounded-full bg-volt text-ink text-3xs font-bold">BARU</span>
          </Link>
          {bpsOn && (
            <Link href={BPS.path} aria-current={bpsActive ? "page" : undefined} className={`${pillBase} ${pillState(bpsActive)}`}>
              Basecamp Padel Series
              {bpsOpen && <span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" />}
            </Link>
          )}
          <Link
            href="/leaderboard"
            aria-current={pathname.startsWith("/leaderboard") ? "page" : undefined}
            className={`${pillBase} ${pillState(pathname.startsWith("/leaderboard"))}`}
          >
            Leaderboard
          </Link>
        </div>

        <div className="flex items-center gap-2">
          {bpsOpen && !bpsActive && (
            <Link
              href={`${BPS.path}#daftar`}
              className="flex items-center gap-1.5 h-[42px] px-4 no-underline bg-yellow text-indigo font-bold text-sm rounded-full whitespace-nowrap transition-transform hover:scale-[1.02] active:scale-[0.98]"
            >
              <TrophyGlyph />
              Daftar Series
            </Link>
          )}
          {account ? (
            <Link
              href={account.href}
              title={account.isStaff ? "Buka halaman admin" : undefined}
              aria-current={!account.isStaff && pathname.startsWith("/akun") ? "page" : undefined}
              className={`flex items-center gap-2 no-underline font-semibold text-sm rounded-full py-1 pl-1 pr-3.5 border transition-colors ${
                !account.isStaff && pathname.startsWith("/akun")
                  ? "bg-snow text-ink border-snow"
                  : "text-snow border-snow/25 hover:border-volt hover:text-volt"
              }`}
            >
              <Avatar name={account.name} photoUrl={account.photoUrl} size={32} />
              <span className="max-w-30 truncate">{account.name}</span>
            </Link>
          ) : (
            <Link
              href={`/masuk?next=${encodeURIComponent(pathname)}`}
              className={`flex items-center gap-2 h-[42px] px-5 no-underline bg-coral text-ink font-bold text-sm rounded-full whitespace-nowrap transition-transform hover:scale-[1.02] active:scale-[0.98] ${
                account === undefined ? "invisible" : ""
              }`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21a8 8 0 0 1 16 0" />
              </svg>
              Masuk / Daftar
            </Link>
          )}
        </div>
      </nav>


      {/* Mobile top bar: Logo on left, Account profile picture on right */}
      <nav
        className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 box-content bg-ink border-b border-snow/10"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <Link href="/" className="flex items-center gap-2 no-underline">
          <MountainMark size={26} />
          <div className="font-display font-bold text-sm leading-none text-snow">
            BASECAMP <span className="text-coral">PADEL</span>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          {bpsOpen && !bpsActive && (
            <Link
              href={`${BPS.path}#daftar`}
              className="flex items-center gap-1 h-8 px-3 no-underline bg-yellow text-indigo font-bold text-xs rounded-full whitespace-nowrap active:scale-95"
            >
              <TrophyGlyph size={14} />
              Daftar Series
            </Link>
          )}
          <Link
            href={account?.href ?? (account === null ? `/masuk?next=${encodeURIComponent(pathname)}` : "/akun")}
            title={account?.isStaff ? "Buka halaman admin" : "Akun saya"}
            aria-label="Akun"
            className={`relative flex items-center justify-center w-8 h-8 rounded-full no-underline transition-transform active:scale-95 ${
              pathname.startsWith("/akun") || pathname.startsWith("/masuk") || Boolean(account?.isStaff && pathname.startsWith("/admin"))
                ? "ring-2 ring-coral"
                : "ring-1 ring-snow/20 hover:ring-snow/40"
            }`}
          >
            {account?.name ? (
              <Avatar name={account.name} photoUrl={account.photoUrl} size={32} />
            ) : (
              <span className="w-full h-full rounded-full bg-snow/10 flex items-center justify-center text-snow/75">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21a8 8 0 0 1 16 0" />
                </svg>
              </span>
            )}
          </Link>
        </div>
      </nav>
    </>
  );
}

export function MobileNav() {
  return null;
}
