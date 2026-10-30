import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy className="mx-auto max-w-xl space-y-4">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-96 rounded-[16px]" />
    </div>
  );
}
