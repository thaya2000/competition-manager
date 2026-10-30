import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy>
      <Skeleton className="mb-2 h-4 w-40" />
      <Skeleton className="mb-6 h-10 w-72" />
      <Skeleton className="mb-4 h-20 w-full" />
      <div className="space-y-2">
        {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
      </div>
    </div>
  );
}
