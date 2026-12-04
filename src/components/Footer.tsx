import Link from "next/link";
import { MountainMark } from "./Logo";
import { BASECAMP_AI_HREF, WHATSAPP_URL, YOUTUBE_URL } from "@/lib/config";

const headingClass = "text-xs font-bold tracking-[0.12em] text-snow/55";
const linkClass = "text-sm text-snow no-underline hover:text-volt transition-colors";
const socialClass =
  "w-11 h-11 rounded-full bg-ink-2 text-snow flex items-center justify-center transition-colors hover:bg-snow/15 hover:text-volt";

/** "+62 857-4189-2603" from a wa.me/6285741892603 link; null when the URL carries no number. */
function whatsappNumber(url: string): string | null {
  const digits = url.match(/wa\.me\/(\d{8,15})/)?.[1];
  if (!digits) return null;
  const cc = digits.startsWith("62") ? "62" : "";
  const rest = digits.slice(cc.length).replace(/^(\d{3})(\d{4})(\d+)$/, "$1-$2-$3");
  return cc ? `+${cc} ${rest}` : rest;
}

export function Footer() {
  const waNumber = whatsappNumber(WHATSAPP_URL);

  return (
    <footer className="bg-ink text-snow mt-auto">
      <div className="max-w-[1200px] mx-auto px-6 md:px-12 pt-12 md:pt-14 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-6">
        <div className="grid grid-cols-2 md:grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-8 gap-y-10 pb-10">
          <div className="col-span-2 md:col-span-1 flex flex-col gap-3.5">
            <Link href="/" className="flex items-center gap-2.5 no-underline">
              <MountainMark size={30} />
              <span className="font-display font-bold text-[15px] leading-none text-snow">
                BASECAMP
                <br />
                <span className="text-coral">PADEL</span>
              </span>
            </Link>
            <p className="m-0 text-sm leading-[1.6] text-snow/70">Komunitas padel tempat semua bertumbuh.</p>
          </div>

          <nav aria-label="Jadwal" className="flex flex-col gap-3">
            <span className={headingClass}>JADWAL</span>
            <Link href="/agenda" className={linkClass}>Semua jadwal</Link>
            <Link href="/jadwal" className={linkClass}>Event</Link>
            <Link href="/liga" className={linkClass}>Liga</Link>
            <Link href="/kelas" className={linkClass}>Kelas</Link>
          </nav>

          <nav aria-label="Komunitas" className="flex flex-col gap-3">
            <span className={headingClass}>KOMUNITAS</span>
            <Link href={BASECAMP_AI_HREF} className={linkClass}>Basecamp AI</Link>
            <Link href="/leaderboard" className={linkClass}>Leaderboard</Link>
            <Link href="/coach" className={linkClass}>Coach</Link>
          </nav>

          <div className="col-span-2 md:col-span-1 flex flex-col gap-3">
            <span className={headingClass}>HUBUNGI KAMI</span>
            <a href={WHATSAPP_URL} target="_blank" rel="noopener" className="no-underline text-snow group">
              <span className="block text-xs text-snow/70">Contact center (WhatsApp)</span>
              <span className="block mt-0.5 font-display font-bold text-title-sm group-hover:text-volt transition-colors">
                {waNumber ?? "Chat via WhatsApp"}
              </span>
            </a>
            <div className="flex gap-2 mt-1">
              <a href="https://instagram.com/basecamppadel" target="_blank" rel="noopener" aria-label="Instagram Basecamp Padel" className={socialClass}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" />
                </svg>
              </a>
              <a href={YOUTUBE_URL} target="_blank" rel="noopener" aria-label="YouTube Basecamp Padel" className={socialClass}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="2" y="5" width="20" height="14" rx="4" />
                  <path d="m10 9 5 3-5 3Z" fill="currentColor" />
                </svg>
              </a>
            </div>
          </div>
        </div>

        <div className="border-t border-snow/10 pt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-caption text-snow/55">
          <div className="flex flex-wrap items-center gap-5">
            <span>© {new Date().getFullYear()} Basecamp Padel</span>
            <Link href="/privasi" className="text-snow/70 no-underline hover:text-volt">Privasi</Link>
            <Link href="/syarat" className="text-snow/70 no-underline hover:text-volt">Syarat</Link>
          </div>
          <span>
            Basecamp AI by <b className="font-display text-snow">Diraya Tech</b>
          </span>
        </div>
      </div>
    </footer>
  );
}
