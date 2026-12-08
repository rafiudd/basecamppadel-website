import Link from "next/link";
import { AI_LOCAL_STUDIO, localJobQuery } from "@/lib/aiLocal";

const PAGES = [
  { href: "/ai-demo/hub", label: "Hub /ai" },
  { href: "/ai-demo", label: "Rekaman event" },
  { href: "/ai-demo/match", label: "Match" },
  { href: "/akun-demo", label: "Profil + Statistik AI" },
];

type DemoSource = "sample" | "poc" | "job";

/**
 * Strip on top of every /ai-demo page: switches between the static design sample, the real AI PoC
 * output, and a result made in the admin AI studio (/admin/ai, dev only).
 */
export function AiDemoBanner({
  current,
  source = "sample",
  pocAvailable = false,
  jobId,
  jobTitle,
  jobWarnings,
}: {
  current: string;
  source?: DemoSource;
  pocAvailable?: boolean;
  /** Set when `source` is "job": the local studio job being shown. */
  jobId?: string;
  jobTitle?: string;
  jobWarnings?: string[];
}) {
  const active: DemoSource = source === "poc" && !pocAvailable ? "sample" : source === "job" && !jobId ? "sample" : source;
  const withSource = (href: string, target: DemoSource) =>
    target === "poc" ? `${href}?source=poc` : target === "job" && jobId ? `${href}${localJobQuery(jobId)}` : href;

  const title =
    active === "job"
      ? `Hasil AI lokal · ${jobTitle ?? jobId} (belum dipublikasikan)`
      : active === "poc"
        ? "PoC Basecamp AI · Data nyata 1 match YouTube (Master Teknik PROD read-only + Gemini)"
        : "Mode demo · Basecamp AI dengan data contoh";

  return (
    <div className={`${active === "sample" ? "bg-volt" : "bg-[#E3F5D9]"} text-ink px-6 md:px-12 py-2.5`}>
      <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row md:flex-wrap md:items-center gap-2 md:gap-x-4">
        <div className="text-caption font-bold whitespace-nowrap">{title}</div>
        <nav aria-label="Halaman demo" className="flex gap-1.5 overflow-x-auto">
          {PAGES.map((p) => (
            <Link
              key={p.href}
              href={withSource(p.href, active)}
              aria-current={current === p.href ? "page" : undefined}
              className={`no-underline whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${
                current === p.href ? "bg-ink text-snow" : "bg-ink/10 text-ink hover:bg-ink/20"
              }`}
            >
              {p.label}
            </Link>
          ))}
          {AI_LOCAL_STUDIO && (
            <Link
              href={jobId ? `/admin/ai?job=${encodeURIComponent(jobId)}` : "/admin/ai"}
              className="no-underline whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold bg-indigo text-snow hover:bg-indigo/80"
            >
              Studio AI lokal
            </Link>
          )}
        </nav>
        {(pocAvailable || jobId) && (
          <div className="md:ml-auto flex items-center gap-1.5 text-xs">
            <Link
              href={withSource(current, "sample")}
              className={`no-underline rounded-full px-3 py-1 font-bold ${
                active === "sample" ? "bg-ink text-snow" : "bg-white/75 text-ink hover:bg-white"
              }`}
            >
              Data contoh
            </Link>
            {pocAvailable && (
              <Link
                href={withSource(current, "poc")}
                className={`no-underline rounded-full px-3 py-1 font-bold ${
                  active === "poc" ? "bg-indigo text-snow" : "bg-white/75 text-ink hover:bg-white"
                }`}
              >
                Real AI PoC (YouTube)
              </Link>
            )}
            {jobId && (
              <Link
                href={withSource(current, "job")}
                className={`no-underline rounded-full px-3 py-1 font-bold ${
                  active === "job" ? "bg-indigo text-snow" : "bg-white/75 text-ink hover:bg-white"
                }`}
              >
                Hasil lokal
              </Link>
            )}
          </div>
        )}
      </div>
      {active === "job" && jobWarnings && jobWarnings.length > 0 && (
        <ul role="alert" className="max-w-[1440px] mx-auto mt-2 flex flex-col gap-1 rounded-lg bg-coral-pale px-3 py-2 text-xs text-ink">
          {jobWarnings.map((w) => (
            <li key={w}>⚠️ {w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
