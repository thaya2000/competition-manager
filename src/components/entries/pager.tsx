"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { pageNumbers } from "@/domain/page-numbers";
import { cn } from "@/lib/utils";

/** Link-based pagination that keeps the other query params. */
export function Pager({ page, pageCount, params, base, className }: { page: number; pageCount: number; params: Record<string, string>; base: string; className?: string }) {
  const t = useTranslations("entries");
  if (pageCount <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    if (p > 1) sp.set("page", String(p));
    const s = sp.toString();
    return s ? `${base}?${s}` : base;
  };
  const cls = "press nums inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] border text-sm font-semibold transition-colors";
  const idle = "border-border bg-card shadow-sm [@media(hover:hover)]:hover:border-primary/60 [@media(hover:hover)]:hover:bg-primary-soft";
  // numbers are plain; only the arrows and the current page are boxed
  const plain = "border-transparent [@media(hover:hover)]:hover:bg-primary-soft";
  const arrow = (to: number, on: boolean, label: string, icon: React.ReactNode) =>
    on
      ? <Link href={href(to)} className={cn(cls, idle)} aria-label={label} title={label}>{icon}</Link>
      : <span className={cn(cls, "border-border bg-card opacity-40")} aria-label={label} aria-disabled>{icon}</span>;
  return (
    <nav aria-label={t("pagination")} className={cn("mt-4 flex items-center gap-1", className)}>
      {arrow(page - 1, page > 1, t("prev"), <ChevronLeft className="size-4" aria-hidden />)}
      {pageNumbers(page, pageCount).map((n, i) =>
        n === null ? (
          <span key={`gap${i}`} className="hidden w-6 text-center text-muted sm:block" aria-hidden>…</span>
        ) : (
          <Link key={n} href={href(n)} aria-label={t("page", { page: n, pages: pageCount })} aria-current={n === page ? "page" : undefined}
            className={cn(cls, "hidden sm:inline-flex", n === page ? "border-transparent bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] text-white shadow-md" : plain)}>
            {n}
          </Link>
        ),
      )}
      <span className="nums px-2 text-sm text-muted sm:hidden">{t("page", { page, pages: pageCount })}</span>
      {arrow(page + 1, page < pageCount, t("next"), <ChevronRight className="size-4" aria-hidden />)}
    </nav>
  );
}
