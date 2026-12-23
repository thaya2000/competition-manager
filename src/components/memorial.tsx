"use client";

import { Flame } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "./states";
import en from "../../messages/en/common.json";
import ta from "../../messages/ta/common.json";
import { localized } from "@/lib/i18n/localized";
import { cn } from "@/lib/utils";

const MSG = { en: en.memorial, ta: ta.memorial };

type Edition = { year: number; name: string; nameTa: string | null; logoUrl: string | null; avatarUrl: string | null; memorialText: string | null; memorialTextTa: string | null };

/** Whose memory the competition is held in comes from the current edition: its name and picture. */
export function useMemorialEdition() {
  return useQuery({
    queryKey: ["memorial-edition"],
    queryFn: async () => ((await (await fetch("/api/public/edition", { cache: "no-store" })).json()) as { edition: Edition | null }).edition,
  });
}

export function MemorialPage({ lang, className, children }: { lang?: "en" | "ta"; className?: string; children: React.ReactNode }) {
  return (
    <div lang={lang} className={cn("memorial", className)}>
      {children}
    </div>
  );
}

/** Portrait, tribute and name. Holds its space while loading so the form below does not jump. */
export function MemorialCrest({ lang, size = "lg" }: { lang: "en" | "ta"; size?: "lg" | "sm" }) {
  const { data: edition, isPending } = useMemorialEdition();
  const box = size === "lg" ? "size-28 sm:size-44" : "size-20";
  // Line 1: title and years. Line 2: highlights, separated by commas.
  const [title, highlights] = ((edition && localized(lang, edition.memorialText ?? "", edition.memorialTextTa)) || "").split(/\r?\n/);
  return (
    <div className="flex flex-col items-center text-center">
      <span className={cn("memorial-portrait inline-flex", box)}>
        <span className="flex size-full items-center justify-center overflow-hidden text-accent">
          {edition?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={edition.logoUrl} alt="" className="size-full object-cover object-top" />
          ) : (
            isPending ? <Skeleton className="size-full rounded-full" /> : <Flame className="size-2/5" aria-hidden />
          )}
        </span>
      </span>
      <p className="memorial-rule mt-5 text-sm font-semibold">{MSG[lang].tribute}</p>
      <div className={cn("mt-2 min-h-[2.4em] text-balance font-serif font-bold leading-tight", size === "lg" ? "text-2xl sm:text-[2.5rem]" : "text-xl sm:text-2xl")}>
        {edition && localized(lang, edition.name, edition.nameTa)}
        {isPending && <Skeleton className="mx-auto h-9 w-64 max-w-full" />}
      </div>
      {title && <p className="mt-2 text-balance font-medium text-accent">{title}</p>}
      {highlights && (
        <ul className="mt-3 flex flex-wrap justify-center gap-2">
          {highlights.split(",").map((h) => h.trim()).filter(Boolean).map((h) => (
            <li key={h} className="memorial-glass !rounded-full px-3 py-1 text-sm">{h}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
