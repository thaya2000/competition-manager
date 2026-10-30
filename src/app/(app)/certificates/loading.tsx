import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-2 h-9 w-56" />
      <Skeleton className="mb-6 h-4 w-80 max-w-full" />
      <Skeleton className="mb-6 h-11 w-full max-w-md" />
      <div className="grid gap-6 lg:grid-cols-[26rem_1fr]">
        <Skeleton className="h-[28rem] rounded-[12px]" />
        <Skeleton className="aspect-[297/210] h-auto rounded-[12px]" />
      </div>
    </div>
  );
}
