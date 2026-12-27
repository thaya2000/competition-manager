"use client";

import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Footer of a paged list; nothing when everything fits on one page. */
export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  const ui = useTranslations("ui");
  const pages = Math.ceil(total / size);
  if (pages < 2) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border bg-background/60 py-1 pl-3 pr-1.5 text-xs text-muted">
      <p className="nums" aria-live="polite">{ui("table.range", { from: page * size + 1, to: Math.min(total, (page + 1) * size), total })}</p>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" className="size-11" disabled={page === 0} aria-label={ui("table.previous")} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden /></Button>
        <span className="nums min-w-16 text-center font-semibold">{ui("table.pageOf", { page: page + 1, pages })}</span>
        <Button variant="ghost" size="icon" className="size-11" disabled={page >= pages - 1} aria-label={ui("table.next")} onClick={() => onPage(page + 1)}><ChevronRight aria-hidden /></Button>
      </div>
    </div>
  );
}
