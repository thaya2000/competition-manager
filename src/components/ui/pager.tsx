"use client";

import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";

const SIZES = [10, 20, 50, 100];

/** The same footer as DataTable, for lists that are not built on it. */
export function Pager({ page, size, total, onPage, onSize }: { page: number; size: number; total: number; onPage: (p: number) => void; onSize: (n: number) => void }) {
  const t = useTranslations("ui");
  const pages = Math.max(1, Math.ceil(total / size));
  if (total === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
      <p className="nums" aria-live="polite">{t("table.range", { from: page * size + 1, to: Math.min(total, (page + 1) * size), total })}</p>
      <div className="flex items-center gap-2">
        <label className="hidden items-center gap-2 sm:flex">
          <span>{t("table.rowsPerPage")}</span>
          <Select value={size} onChange={(e) => { onSize(Number(e.target.value)); onPage(0); }} className="h-10 w-20">
            {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </label>
        <Button variant="secondary" size="icon" className="size-11 md:size-10" disabled={page === 0} aria-label={t("table.previous")} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden /></Button>
        <span className="nums min-w-20 text-center">{t("table.pageOf", { page: page + 1, pages })}</span>
        <Button variant="secondary" size="icon" className="size-11 md:size-10" disabled={page >= pages - 1} aria-label={t("table.next")} onClick={() => onPage(page + 1)}><ChevronRight aria-hidden /></Button>
      </div>
    </div>
  );
}
