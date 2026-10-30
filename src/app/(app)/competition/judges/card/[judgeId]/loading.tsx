import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-6 h-8 w-48" />
      <Skeleton className="mx-auto h-96 max-w-md" />
    </div>
  );
}
