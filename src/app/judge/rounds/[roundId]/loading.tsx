import { Skeleton } from "@/components/states";

export default function Loading() {
  return (
    <main className="mx-auto flex h-app w-full max-w-3xl flex-col px-4 pt-safe" aria-busy>
      <Skeleton className="mt-2 h-11 w-32" />
      <Skeleton className="mt-3 h-6 w-64" />
      <Skeleton className="mt-3 h-12 w-full rounded-2xl" />
      <Skeleton className="mt-6 h-10 w-3/4" />
      <Skeleton className="mt-4 h-12 w-full rounded-2xl" />
      <Skeleton className="mt-4 h-40 w-full rounded-2xl" />
      <Skeleton className="mt-4 h-40 w-full rounded-2xl" />
    </main>
  );
}
