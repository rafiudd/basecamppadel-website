import Link from "next/link";

const PAGES = [
  { href: "/ai-demo/hub", label: "Hub /ai" },
  { href: "/ai-demo", label: "Rekaman event" },
  { href: "/ai-demo/match", label: "Match" },
  { href: "/akun-demo", label: "Profil + Statistik AI" },
];

/** Strip on top of every /ai-demo page: switches between static design sample and real AI PoC output. */
export function AiDemoBanner({
  current,
  source = "sample",
  pocAvailable = false,
}: {
  current: string;
  source?: "sample" | "poc";
  pocAvailable?: boolean;
}) {
  const isPoc = source === "poc" && pocAvailable;
  const withSource = (href: string, targetSource: "sample" | "poc") =>
    targetSource === "poc" ? `${href}?source=poc` : href;

  return (
    <div className={`${isPoc ? "bg-[#E3F5D9]" : "bg-volt"} text-ink px-6 md:px-12 py-2.5`}>
      <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row md:flex-wrap md:items-center gap-2 md:gap-x-4">
        <div className="text-caption font-bold whitespace-nowrap">
          {isPoc
            ? "PoC Basecamp AI · Data nyata 1 match YouTube (Master Teknik PROD read-only + Gemini)"
            : "Mode demo · Basecamp AI dengan data contoh"}
        </div>
        <nav aria-label="Halaman demo" className="flex gap-1.5 overflow-x-auto">
          {PAGES.map((p) => (
            <Link
              key={p.href}
              href={withSource(p.href, isPoc ? "poc" : "sample")}
              aria-current={current === p.href ? "page" : undefined}
              className={`no-underline whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${
                current === p.href ? "bg-ink text-snow" : "bg-ink/10 text-ink hover:bg-ink/20"
              }`}
            >
              {p.label}
            </Link>
          ))}
        </nav>
        {pocAvailable && (
          <div className="md:ml-auto flex items-center gap-1.5 text-xs">
            <Link
              href={withSource(current, "sample")}
              className={`no-underline rounded-full px-3 py-1 font-bold ${
                !isPoc ? "bg-ink text-snow" : "bg-white/75 text-ink hover:bg-white"
              }`}
            >
              Data contoh
            </Link>
            <Link
              href={withSource(current, "poc")}
              className={`no-underline rounded-full px-3 py-1 font-bold ${
                isPoc ? "bg-indigo text-snow" : "bg-white/75 text-ink hover:bg-white"
              }`}
            >
              Real AI PoC (YouTube)
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
