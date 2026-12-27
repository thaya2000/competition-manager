"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { InfoHint } from "@/components/ui/info-hint";
import { Select } from "@/components/ui/input";
import { pageNumbers } from "@/domain/page-numbers";
import { cn } from "@/lib/utils";

export const PAGE_SIZES = [10, 25, 50, 100];
export const DEFAULT_SIZE = 25;
export const readSize = (v: string | null) => (PAGE_SIZES.includes(Number(v)) ? Number(v) : DEFAULT_SIZE);

/** The same address with another page; other filters stay. */
export function pageHref(base: string, params: Record<string, string>, page: number) {
  const sp = new URLSearchParams(Object.entries(params).filter(([k, v]) => v && k !== "page"));
  if (page > 1) sp.set("page", String(page));
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

type Go = { page: number; pageCount: number; onPage?: (p: number) => void; href?: (p: number) => string };

/** One page button: a link when the page lives in the address, a button otherwise. */
function Go({ to, href, onPage, disabled, className, children, ...aria }: {
  to: number; href?: Go["href"]; onPage?: Go["onPage"]; disabled?: boolean; className: string; children: React.ReactNode;
  "aria-label": string; "aria-current"?: "page";
}) {
  if (disabled) return <span className={cn(className, "opacity-40")} aria-disabled {...aria}>{children}</span>;
  if (href) return <Link href={href(to)} className={className} {...aria}>{children}</Link>;
  return <button type="button" onClick={() => onPage?.(to)} className={className} {...aria}>{children}</button>;
}

function PageButtons({ page, pageCount, onPage, href }: Go) {
  const t = useTranslations("ui.paging");
  if (pageCount <= 1) return null;
  const cls = "press nums inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] border text-sm font-semibold transition-colors";
  const boxed = "border-border bg-card shadow-sm [@media(hover:hover)]:hover:border-primary/60 [@media(hover:hover)]:hover:bg-primary-soft";
  const go = { href, onPage };
  return (
    <nav aria-label={t("pages")} className="flex items-center gap-1">
      <Go {...go} to={page - 1} disabled={page <= 1} className={cn(cls, boxed)} aria-label={t("prev")}><ChevronLeft className="size-4" aria-hidden /></Go>
      {pageNumbers(page, pageCount).map((n, i) =>
        n === null ? (
          <span key={`gap${i}`} className="hidden w-6 text-center text-muted sm:block" aria-hidden>…</span>
        ) : (
          // numbers are plain; only the arrows and the current page are boxed
          <Go key={n} {...go} to={n} aria-label={t("page", { page: n, pages: pageCount })} aria-current={n === page ? "page" : undefined}
            className={cn(cls, "hidden sm:inline-flex", n === page ? "border-transparent bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-md" : "border-transparent [@media(hover:hover)]:hover:bg-primary-soft")}>
            {n}
          </Go>
        ),
      )}
      <span className="nums px-2 text-sm text-muted sm:hidden">{t("page", { page, pages: pageCount })}</span>
      <Go {...go} to={page + 1} disabled={page >= pageCount} className={cn(cls, boxed)} aria-label={t("next")}><ChevronRight className="size-4" aria-hidden /></Go>
    </nav>
  );
}

/** The one bar under every paged list: how many are shown, rows per page and page numbers. */
export function PagingBar({ total, size, onSize, summary, hint, className, ...pager }: Go & {
  total: number; size: number; onSize: (n: number) => void;
  /** replaces "1–25 of 348" */
  summary?: React.ReactNode; hint?: string; className?: string;
}) {
  const t = useTranslations("ui.paging");
  const b = (c: React.ReactNode) => <b className="font-semibold text-foreground">{c}</b>;
  return (
    <div className={cn("mb-1 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[18px] border border-border bg-card p-2 pl-4 shadow-[var(--shadow-lg)]", className)}>
      <p className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
        <span className="nums">{summary ?? t.rich("showing", { from: (pager.page - 1) * size + 1, to: Math.min(total, pager.page * size), total, b })}</span>
        {hint && <InfoHint>{hint}</InfoHint>}
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-2 text-sm text-muted">
          {t("perPage")}
          <Select className="nums h-11 w-20 rounded-[12px] text-sm text-foreground" value={size} onChange={(e) => onSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </label>
        <PageButtons {...pager} />
      </div>
    </div>
  );
}
