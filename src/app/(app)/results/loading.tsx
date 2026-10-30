import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy>
      <Skeleton className="mb-2 h-4 w-32" />
      <Skeleton className="mb-6 h-10 w-64" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28 w-full" />)}
      </div>
    </div>
  );
}
