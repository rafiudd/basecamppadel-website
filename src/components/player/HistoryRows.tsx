import Link from "next/link";

/**
 * "Riwayat event" and "Match terakhir" rows from the v3 profile design, shared by /akun (tab Riwayat)
 * and /leaderboard/[id]. The design's AI rating chip on match rows waits for Basecamp AI data.
 */

export const historyCard = "rounded-[20px] bg-white border border-ink/8 p-5 md:p-6 flex flex-col text-ink";

export function HistoryCardHead({ title, meta }: { title: string; meta?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 pb-1.5">
      <h2 className="m-0 font-display font-bold text-xl md:text-[22px]">{title}</h2>
      {meta && <span className="text-caption text-ink/65">{meta}</span>}
    </div>
  );
}

export type HistoryKind = "mabar" | "kompetisi" | "coaching";

const KIND: Record<HistoryKind, { label: string; className: string }> = {
  mabar: { label: "Mabar", className: "bg-[#FFF4D1]" },
  kompetisi: { label: "Kompetisi", className: "bg-[#FFE4DE]" },
  coaching: { label: "Coaching", className: "bg-[#E3F5D9]" },
};

/** "Mabar" / "Kompetisi" text from older data → the kind key; null when unknown. */
export function historyKind(label: string | null | undefined): HistoryKind | null {
  const k = label?.toLowerCase();
  return k === "mabar" || k === "kompetisi" || k === "coaching" ? k : null;
}

const rowBase = "flex items-center gap-3.5 py-3.5 border-b border-[#F1ECE3] last:border-b-0 text-ink";

export function EventHistoryRow({
  date,
  title,
  kind,
  detail,
  points,
  href,
  action,
}: {
  /** Already formatted: "26 Nov". */
  date: string;
  title: string;
  kind: HistoryKind | null;
  /** "Grup B · 2 menang", "Peringkat 2" … */
  detail?: string;
  /** Already formatted: "+2 poin"; null shows a dash. */
  points: string | null;
  href?: string;
  /** Extra link before the points ("Lihat rapor →"). */
  action?: React.ReactNode;
}) {
  const body = (
    <>
      <span className="flex-none w-14 text-caption text-ink/65">{date}</span>
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="font-semibold truncate">{title}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {kind && <span className={`px-2 py-0.5 rounded-full text-xs ${KIND[kind].className}`}>{KIND[kind].label}</span>}
          {detail && <span className="text-xs text-ink/65">{detail}</span>}
        </span>
      </span>
    </>
  );
  const tail = (
    <>
      {action}
      <span className={`flex-none font-semibold whitespace-nowrap ${points ? "" : "text-ink/40"}`}>{points ?? "–"}</span>
    </>
  );

  // The row links to the event; a separate action link can't nest inside it, so it sits beside.
  return href && !action ? (
    <Link href={href} className={`${rowBase} no-underline hover:bg-ink/3 -mx-2 px-2 rounded-lg transition-colors`}>
      {body}
      {tail}
    </Link>
  ) : (
    <div className={rowBase}>
      {body}
      {tail}
    </div>
  );
}

export type MatchResult = "W" | "L" | "live" | null;

export function MatchHistoryRow({
  vs,
  meta,
  score,
  result,
  streamUrl,
}: {
  /** "vs Arya / Bima". */
  vs: string;
  /** "Mabar · Match 1", "bareng Rafi · Grup A" … */
  meta?: string;
  score?: string | null;
  result: MatchResult;
  /** Replay link, when the match was streamed. */
  streamUrl?: string | null;
}) {
  return (
    <div className={`${rowBase} gap-2.5`}>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-sm truncate">{vs}</span>
        {meta && <span className="block text-xs text-ink/65 truncate">{meta}</span>}
      </span>
      {score && <span className="flex-none font-display font-bold">{score}</span>}
      {result === "live" ? (
        <span className="flex-none inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-coral/20 text-[#A8321A]">
          <span className="w-1.5 h-1.5 rounded-full bg-coral animate-livepulse" />
          Live
        </span>
      ) : result ? (
        <span
          className={`flex-none px-2 py-0.5 rounded-full text-xs font-semibold ${
            result === "W" ? "bg-[#E3F5D9] text-[#2F6B12]" : "bg-[#FFE4DE] text-[#A8321A]"
          }`}
        >
          {result === "W" ? "Menang" : "Kalah"}
        </span>
      ) : null}
      {streamUrl && (
        <a
          href={streamUrl}
          target="_blank"
          rel="noopener"
          aria-label="Tonton replay match ini"
          title="Tonton replay"
          className="flex-none w-7 h-7 rounded-full bg-ink/6 text-ink/70 flex items-center justify-center hover:bg-coral hover:text-ink transition-colors"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
        </a>
      )}
    </div>
  );
}
