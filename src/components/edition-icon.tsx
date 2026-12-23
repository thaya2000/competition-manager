"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useMemorialEdition } from "./memorial";

/** Uses the current edition's own website icon. The built-in medal stays when it has none. */
export function EditionIcon() {
  const { data: edition } = useMemorialEdition();
  const pathname = usePathname(); // page changes can put the built-in links back
  const picture = edition?.avatarUrl;
  useEffect(() => {
    if (!picture) return;
    for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]')) {
      link.href = picture;
      link.removeAttribute("type"); // the browser reads the kind from the file
    }
  }, [picture, pathname]);
  return null;
}
