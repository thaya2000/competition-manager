import { Skeleton } from "@/components/states";
import { Card } from "@/components/ui/card";

/** Mirrors the dashboard layout: header, 4 stats, pipeline, results + side column, table, charts. */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="space-y-3">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} className="space-y-4 p-5 sm:p-6">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-20" />
          </Card>
        ))}
      </div>
      <Card className="flex gap-6 overflow-hidden p-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex min-w-[15rem] flex-1 items-center gap-4">
            <Skeleton className="size-16 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
        ))}
      </Card>
      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card className="space-y-4 p-6">
          <Skeleton className="h-5 w-40" />
          <div className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-44 rounded-[12px]" />)}
          </div>
        </Card>
        <Card className="space-y-3 p-6">
          <Skeleton className="h-5 w-32" />
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-11" />)}
        </Card>
      </div>
      <Card className="space-y-3 p-6">
        <Skeleton className="h-5 w-40" />
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-10" />)}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-[12px]" />
        <Skeleton className="h-72 rounded-[12px]" />
      </div>
    </div>
  );
}
