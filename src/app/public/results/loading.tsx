import { Skeleton } from "@/components/states";
import { Card } from "@/components/ui/card";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6" aria-busy="true">
      <div className="space-y-3 py-8">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-72 max-w-full" />
      </div>
      <Skeleton className="mb-4 h-6 w-40" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Card key={i} className="space-y-3 p-5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </Card>
        ))}
      </div>
    </div>
  );
}
