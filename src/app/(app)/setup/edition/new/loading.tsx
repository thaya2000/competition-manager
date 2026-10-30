import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true" className="mx-auto max-w-2xl">
      <Skeleton className="mb-6 h-10 w-64" />
      <Skeleton className="mb-6 h-8 w-full" />
      <Skeleton className="h-96 w-full rounded-[12px]" />
    </div>
  );
}
