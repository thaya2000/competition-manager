"use client";

import { useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { localized } from "@/lib/i18n/localized";

export type FilterOptions = {
  categories: { id: string; code: string; name: string; nameTa: string | null; competitions: { id: string; name: string; nameTa: string | null }[] }[];
  schools: string[];
};

const KEYS = ["q", "category", "competition", "school", "status", "source"] as const;

/** URL-driven filters: the server page reads searchParams, so pagination and export stay consistent. */
export function EntriesFilters({ options }: { options: FilterOptions }) {
  const t = useTranslations("entries");
  const tc = useTranslations("common.status");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [school, setSchool] = useState(sp.get("school") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const push = (patch: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    start(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const debounced = (k: string, v: string) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => push({ [k]: v.trim() }), 350);
  };

  const category = sp.get("category") ?? "";
  const comps = options.categories.filter((c) => !category || c.id === category).flatMap((c) => c.competitions);
  const active = KEYS.some((k) => sp.get(k));

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[20px] border border-border/60 bg-card p-2 shadow-[var(--shadow-md)]" aria-busy={pending}>
      <div className="relative min-w-60 flex-[1.6]">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input
          type="search"
          inputMode="search"
          aria-label={t("filters.search")}
          placeholder={t("filters.search")}
          className="h-11 rounded-full pl-9 text-base"
          value={q}
          onChange={(e) => { setQ(e.target.value); debounced("q", e.target.value); }}
        />
      </div>
      <div className="grid min-w-0 flex-[5] basis-full grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:basis-0">
        <Select aria-label={t("filters.category")} className="h-11 text-base" value={category} onChange={(e) => push({ category: e.target.value, competition: "" })}>
          <option value="">{t("filters.category")}: {t("filters.all")}</option>
          {options.categories.map((c) => <option key={c.id} value={c.id}>{c.code}, {localized(locale, c.name, c.nameTa)}</option>)}
        </Select>
        <Select aria-label={t("filters.competition")} className="h-11 text-base" value={sp.get("competition") ?? ""} onChange={(e) => push({ competition: e.target.value })}>
          <option value="">{t("filters.competition")}: {t("filters.all")}</option>
          {comps.map((c) => <option key={c.id} value={c.id}>{localized(locale, c.name, c.nameTa)}</option>)}
        </Select>
        <div>
          <Input
            list="entry-schools"
            aria-label={t("filters.school")}
            placeholder={t("filters.school")}
            className="h-11 text-base"
            value={school}
            onChange={(e) => { setSchool(e.target.value); debounced("school", e.target.value); }}
          />
          <datalist id="entry-schools">{options.schools.map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <Select aria-label={t("filters.status")} className="h-11 text-base" value={sp.get("status") ?? ""} onChange={(e) => push({ status: e.target.value })}>
          <option value="">{t("filters.status")}: {t("filters.all")}</option>
          <option value="REGISTERED">{tc("REGISTERED")}</option>
          <option value="WITHDRAWN">{tc("WITHDRAWN")}</option>
        </Select>
        <Select aria-label={t("filters.source")} className="h-11 text-base" value={sp.get("source") ?? ""} onChange={(e) => push({ source: e.target.value })}>
          <option value="">{t("filters.source")}: {t("filters.all")}</option>
          {(["MANUAL", "IMPORT", "ONLINE"] as const).map((s) => <option key={s} value={s}>{t(`source.${s}`)}</option>)}
        </Select>
      </div>
      {active && (
        <Button variant="ghost" size="sm" className="min-h-11 rounded-full" aria-label={t("filters.clear")} title={t("filters.clear")} onClick={() => { clearTimeout(timer.current); setQ(""); setSchool(""); start(() => router.replace(pathname, { scroll: false })); }}>
          <X aria-hidden />
        </Button>
      )}
    </div>
  );
}
