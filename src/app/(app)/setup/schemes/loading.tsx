import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-3 h-4 w-40" />
      <Skeleton className="mb-6 h-10 w-72" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-[12px]" />)}
      </div>
    </div>
  );
}
