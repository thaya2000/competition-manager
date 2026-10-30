"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

/** Re-fetches the server component data while the tab is visible (live judge progress). */
export function AutoRefresh({ everyMs = 15_000 }: { everyMs?: number }) {
  const router = useRouter();
  React.useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, everyMs);
    return () => clearInterval(id);
  }, [router, everyMs]);
  return null;
}
