import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-3 h-9 w-56" />
      <Skeleton className="mb-6 h-4 w-96 max-w-full" />
      <Card className="max-w-2xl"><CardContent className="space-y-4"><Skeleton className="h-4 w-48" /><Skeleton className="h-16 w-full" /><Skeleton className="h-12 w-44" /></CardContent></Card>
    </div>
  );
}
