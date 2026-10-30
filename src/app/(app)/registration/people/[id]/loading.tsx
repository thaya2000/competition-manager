import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div role="status" aria-busy className="space-y-4">
      <Skeleton className="h-9 w-64" />
      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <Skeleton className="h-72" />
        <div className="space-y-4"><Skeleton className="h-48" /><Skeleton className="h-48" /></div>
      </div>
    </div>
  );
}
