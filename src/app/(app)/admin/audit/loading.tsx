import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-3 h-9 w-48" />
      <Skeleton className="mb-6 h-4 w-80 max-w-full" />
      <Card className="mb-4 p-4"><Skeleton className="h-11 w-full" /></Card>
      <Card className="divide-y divide-border">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 p-4"><Skeleton className="size-9 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-56 max-w-full" /><Skeleton className="h-3 w-40" /></div></div>
        ))}
      </Card>
    </div>
  );
}
