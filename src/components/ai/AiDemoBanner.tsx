import Link from "next/link";

const PAGES = [
  { href: "/ai-demo/hub", label: "Hub /ai" },
  { href: "/ai-demo", label: "Rekaman event" },
  { href: "/ai-demo/match", label: "Match" },
  { href: "/akun-demo", label: "Profil + Statistik AI" },
];

/** Strip on top of every /ai-demo page: sample data, and jumps between the Basecamp AI screens. */
export function AiDemoBanner({ current }: { current: string }) {
  return (
    <div className="bg-volt text-ink px-6 md:px-12 py-2.5">
      <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row md:flex-wrap md:items-center gap-2 md:gap-x-4">
        <div className="text-caption font-bold whitespace-nowrap">Mode demo · Basecamp AI dengan data contoh</div>
        <nav aria-label="Halaman demo" className="flex gap-1.5 overflow-x-auto">
          {PAGES.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              aria-current={current === p.href ? "page" : undefined}
              className={`no-underline whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${
                current === p.href ? "bg-ink text-snow" : "bg-ink/10 text-ink hover:bg-ink/20"
              }`}
            >
              {p.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
