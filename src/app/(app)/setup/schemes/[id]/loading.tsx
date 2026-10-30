import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-3 h-4 w-40" />
      <Skeleton className="mb-6 h-10 w-72" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="space-y-6">
          <Skeleton className="h-28 rounded-[12px]" />
          <Skeleton className="h-96 rounded-[12px]" />
        </div>
        <Skeleton className="h-[32rem] rounded-[12px]" />
      </div>
    </div>
  );
}
