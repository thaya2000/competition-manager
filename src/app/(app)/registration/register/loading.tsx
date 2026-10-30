import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy className="space-y-5">
      <div className="mb-6 space-y-2">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-4 w-80" />
      </div>
      <Skeleton className="h-36 rounded-[16px]" />
      <Skeleton className="h-96 rounded-[16px]" />
      <Skeleton className="h-80 rounded-[16px]" />
    </div>
  );
}
