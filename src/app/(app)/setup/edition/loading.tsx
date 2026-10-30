import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-2 h-4 w-32" />
      <Skeleton className="mb-6 h-10 w-64" />
      <Skeleton className="h-64 w-full rounded-[12px]" />
      <Skeleton className="mt-8 h-40 w-full rounded-[12px]" />
    </div>
  );
}
