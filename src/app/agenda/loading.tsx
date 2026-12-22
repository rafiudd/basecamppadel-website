import { PublicShell } from "@/components/PublicShell";
import { Skeleton } from "@/components/ui/Skeleton";

/** Mirrors AgendaClient: indigo hero (title, filter chips, 7-day strip), day groups of cards, sidebar. */
export default function Loading() {
  return (
    <PublicShell>
      <section className="bg-indigo px-6 md:px-12 pt-10 pb-7">
        <div className="max-w-[1200px] mx-auto flex flex-col gap-5">
          <div className="flex flex-col gap-2.5">
            <Skeleton tone="dark" className="h-3.5 w-16" />
            <Skeleton tone="dark" className="h-10 md:h-12 w-56 md:w-72" />
            <Skeleton tone="dark" className="h-4 w-full max-w-[560px]" />
            <Skeleton tone="dark" className="h-4 w-48" />
          </div>
          <div className="flex flex-wrap gap-2">
            {["w-[88px]", "w-24", "w-[116px]", "w-[72px]", "w-20"].map((w) => (
              <Skeleton key={w} tone="dark" className={`h-[42px] rounded-full ${w}`} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 grid grid-cols-7 gap-1.5 md:gap-2">
              {Array.from({ length: 7 }).map((_, i) => (
                <Skeleton key={i} tone="dark" className="h-[76px] md:h-[96px] rounded-2xl" />
              ))}
            </div>
            <Skeleton tone="dark" className="flex-none w-10 h-10 rounded-full" />
          </div>
        </div>
      </section>

      <div className="max-w-[1280px] mx-auto w-full box-border px-6 md:px-10 pt-8 pb-14 flex flex-wrap gap-7 items-start">
        <div className="flex-[999_1_560px] min-w-0 flex flex-col gap-7">
          <Skeleton className="h-7 w-64" />
          {[2, 1, 1].map((cards, g) => (
            <div key={g} className="flex flex-col gap-2.5">
              <div className="pb-2 border-b border-ink/8">
                <Skeleton className="h-5 w-40" />
              </div>
              {Array.from({ length: cards }).map((_, i) => (
                <div key={i} className="flex flex-wrap items-center gap-x-5 gap-y-4 p-4 md:px-5 md:py-[18px] rounded-panel bg-white border border-ink/8">
                  <div className="w-16 flex-none flex flex-col gap-1.5">
                    <Skeleton className="h-5 w-14" />
                    <Skeleton className="h-3 w-10" />
                  </div>
                  <div className="flex-[1_1_260px] min-w-0 flex flex-col gap-2">
                    <div className="flex gap-1.5">
                      <Skeleton className="h-5 w-16 rounded-full" />
                      <Skeleton className="h-5 w-20 rounded-full" />
                    </div>
                    <Skeleton className="h-5 w-3/4 max-w-[320px]" />
                    <Skeleton className="h-3.5 w-1/2 max-w-[240px]" />
                    <Skeleton className="h-1.5 w-full max-w-[320px] rounded-full" />
                  </div>
                  <Skeleton className="ml-auto h-11 w-32 rounded-full" />
                </div>
              ))}
            </div>
          ))}
        </div>

        <aside className="flex-[1_1_320px] min-w-0 md:max-w-[400px] flex flex-col gap-4">
          <div className="rounded-[20px] bg-indigo p-[22px] flex flex-col gap-3.5">
            <Skeleton tone="dark" className="h-3.5 w-28" />
            <Skeleton tone="dark" className="h-6 w-40" />
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} tone="dark" className="h-[22px] w-full" />
            ))}
            <Skeleton tone="dark" className="h-[46px] w-full rounded-full" />
          </div>
          <div className="rounded-[20px] bg-white border border-ink/8 p-[22px] flex flex-col gap-3">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        </aside>
      </div>
    </PublicShell>
  );
}
