import { PublicShell } from "@/components/PublicShell";
import { Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <PublicShell>
      <section className="bg-indigo px-6 md:px-12 pt-7 md:pt-9">
        <div className="w-full max-w-[1440px] mx-auto flex flex-col gap-3.5">
          <Skeleton tone="dark" className="h-4 w-48" />
          <div className="flex gap-2">
            <Skeleton tone="dark" className="h-6 w-20 rounded-full" />
            <Skeleton tone="dark" className="h-6 w-28 rounded-full" />
          </div>
          <Skeleton tone="dark" className="h-11 w-2/3 max-w-[480px]" />
          <Skeleton tone="dark" className="h-4 w-full max-w-[560px]" />
          <div className="flex gap-1.5 pt-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} tone="dark" className="h-11 w-24 rounded-b-none rounded-t-xl" />
            ))}
          </div>
        </div>
      </section>

      <div className="px-6 md:px-12 py-6">
        <div className="w-full max-w-[1440px] mx-auto flex flex-col gap-4">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      </div>
    </PublicShell>
  );
}
