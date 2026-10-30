import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-6 h-10 w-48" />
      <Skeleton className="h-[32rem] w-full max-w-2xl rounded-[12px]" />
    </div>
  );
}
