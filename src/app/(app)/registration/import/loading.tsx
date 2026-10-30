import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div role="status" aria-busy className="space-y-4">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-8 w-full max-w-xl" />
      <Skeleton className="h-64 rounded-[16px]" />
      <Skeleton className="h-20" />
    </div>
  );
}
