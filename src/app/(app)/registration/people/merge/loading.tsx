import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div role="status" aria-busy className="space-y-4">
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
    </div>
  );
}
