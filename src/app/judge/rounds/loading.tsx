import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pt-safe" aria-busy>
      <div className="flex justify-between py-3">
        <Skeleton className="h-11 w-28 rounded-full" />
        <Skeleton className="size-11 rounded-full" />
      </div>
      <Skeleton className="mt-2 h-9 w-48" />
      <Skeleton className="mb-5 mt-2 h-4 w-40" />
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-36 w-full rounded-2xl" />
        ))}
      </div>
    </main>
  );
}
