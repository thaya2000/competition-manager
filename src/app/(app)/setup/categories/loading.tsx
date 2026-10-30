import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-6 h-10 w-72" />
      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full rounded-[12px]" />)}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-56 w-full rounded-[12px]" />)}
        </div>
      </div>
    </div>
  );
}
