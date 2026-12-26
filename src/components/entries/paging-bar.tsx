"use client";

import { useTranslations } from "next-intl";
import { InfoHint } from "@/components/ui/info-hint";
import { Select } from "@/components/ui/input";
import { Pager } from "./pager";

export const PAGE_SIZES = [10, 25, 50, 100];
export const DEFAULT_SIZE = 25;
export const readSize = (v: string | null) => (PAGE_SIZES.includes(Number(v)) ? Number(v) : DEFAULT_SIZE);

/** The bar pinned under a list: how many are shown, rows per page and page numbers. */
export function PagingBar({ summary, hint, size, onSize, ...pager }: { summary: React.ReactNode; hint: string; size: number; onSize: (n: number) => void; page: number; pageCount: number; params: Record<string, string>; base: string }) {
  const t = useTranslations("entries");
  return (
    <div className="mb-1 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[18px] border border-border bg-card p-2 pl-4 shadow-[var(--shadow-lg)]">
      <p className="flex items-center gap-2 text-sm text-muted">
        <span className="nums">{summary}</span>
        <InfoHint>{hint}</InfoHint>
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-2 text-sm text-muted">
          {t("perPage")}
          <Select className="nums h-11 w-20 rounded-[12px] text-sm text-foreground" value={size} onChange={(e) => onSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </label>
        <Pager {...pager} className="mt-0" />
      </div>
    </div>
  );
}
