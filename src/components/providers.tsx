"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CHANGED_EVENT } from "@/lib/api/client";
import { EditionIcon } from "./edition-icon";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: false } } }));
  const router = useRouter();
  useEffect(() => {
    // After a write: refetch API data, and re-render the pages that still read on the server.
    // Screens not on view are dropped, so a form never starts from data that is out of date.
    const reload = () => { client.removeQueries({ type: "inactive" }); void client.invalidateQueries(); router.refresh(); };
    window.addEventListener(CHANGED_EVENT, reload);
    return () => window.removeEventListener(CHANGED_EVENT, reload);
  }, [client, router]);
  return (
    <QueryClientProvider client={client}>
      {children}
      <EditionIcon />
      <Toaster position="bottom-right" richColors closeButton />
    </QueryClientProvider>
  );
}
