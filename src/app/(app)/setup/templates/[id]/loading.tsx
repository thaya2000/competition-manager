import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-6 h-9 w-72" />
      <div className="grid gap-6 xl:grid-cols-2">
        <Skeleton className="h-[32rem] rounded-[12px]" />
        <Skeleton className="aspect-[297/210] h-auto rounded-[12px]" />
      </div>
    </div>
  );
}
