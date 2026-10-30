import { Skeleton } from "@/components/states";

/** Dark kiosk-shaped skeleton: header, title, three podium rows. */
export default function Loading() {
  return (
    <div className="fixed inset-0 flex flex-col gap-8 bg-[#0e1020] p-[clamp(1rem,3.5vw,4rem)]" aria-busy="true">
      <div className="flex items-center gap-4">
        <Skeleton className="size-14 rounded-xl bg-white/10" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-32 bg-white/10" />
          <Skeleton className="h-6 w-64 max-w-full bg-white/10" />
        </div>
      </div>
      <div className="m-auto w-full max-w-6xl space-y-4">
        <Skeleton className="h-4 w-40 bg-white/10" />
        <Skeleton className="h-16 w-4/5 bg-white/10" />
        {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-24 rounded-2xl bg-white/10" />)}
      </div>
    </div>
  );
}
