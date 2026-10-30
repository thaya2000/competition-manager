import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div role="status" aria-busy className="space-y-4">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-11" />
      <div className="space-y-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
    </div>
  );
}
