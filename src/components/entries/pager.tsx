"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Link-based pagination that keeps the other query params. */
export function Pager({ page, pageCount, params, base, className }: { className?: string; page: number; pageCount: number; params: Record<string, string>; base: string }) {
  const t = useTranslations("entries");
  if (pageCount <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    if (p > 1) sp.set("page", String(p));
    const s = sp.toString();
    return s ? `${base}?${s}` : base;
  };
  const cls = "press inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-card px-4 text-sm font-medium shadow-sm [@media(hover:hover)]:hover:bg-primary-soft";
  return (
    <nav aria-label="Pagination" className={cn("mt-4 flex items-center justify-between gap-3", className)}>
      {page > 1 ? <Link href={href(page - 1)} className={cls}><ChevronLeft className="size-4" aria-hidden />{t("prev")}</Link> : <span className={cn(cls, "pointer-events-none opacity-40")} aria-disabled><ChevronLeft className="size-4" aria-hidden />{t("prev")}</span>}
      <span className="nums text-sm text-muted">{t("page", { page, pages: pageCount })}</span>
      {page < pageCount ? <Link href={href(page + 1)} className={cls}>{t("next")}<ChevronRight className="size-4" aria-hidden /></Link> : <span className={cn(cls, "pointer-events-none opacity-40")} aria-disabled>{t("next")}<ChevronRight className="size-4" aria-hidden /></span>}
    </nav>
  );
}
