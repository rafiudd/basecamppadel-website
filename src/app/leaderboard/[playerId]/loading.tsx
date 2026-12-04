import { PublicShell } from "@/components/PublicShell";
import { Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <PublicShell>
      <section className="bg-indigo px-6 md:px-10 py-8 md:py-10">
        <div className="max-w-[1200px] mx-auto flex flex-col md:flex-row gap-8 md:items-center">
          <div className="flex-1 min-w-0 flex flex-col gap-3.5">
            <Skeleton tone="dark" className="h-4 w-28" />
            <div className="flex items-end gap-4">
              <Skeleton tone="dark" className="h-16 md:h-20 w-14 md:w-16" />
              <Skeleton tone="dark" className="h-10 md:h-12 w-2/3 max-w-[380px]" />
            </div>
            <div className="flex gap-2">
              <Skeleton tone="dark" className="h-7 w-16 rounded-full" />
              <Skeleton tone="dark" className="h-7 w-20 rounded-full" />
              <Skeleton tone="dark" className="h-7 w-24 rounded-full" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-1.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} tone="dark" className="h-[76px] w-full rounded-[14px]" />
              ))}
            </div>
          </div>
          <Skeleton tone="dark" className="flex-none w-[200px] sm:w-[240px] md:w-[300px] aspect-[4/5] rounded-[20px]" />
        </div>
      </section>

      <div className="px-6 md:px-10 py-8">
        <div className="w-full max-w-[1200px] mx-auto flex flex-col gap-4">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </div>
    </PublicShell>
  );
}
