"use client";

import { useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CircleCheck, FileUp, Layers, School, Search, Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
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
      <div className="relative min-w-52 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input
          type="search"
          inputMode="search"
          aria-label={t("filters.search")}
          placeholder={t("filters.searchShort")}
          className="h-11 rounded-[10px] pl-9 text-base"
          value={q}
          onChange={(e) => { setQ(e.target.value); debounced("q", e.target.value); }}
        />
      </div>
      <div className="grid min-w-0 flex-[5] basis-full grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:basis-0">
        <Combobox id="filter-category" columns={3} icon={<Layers />} active={!!category} aria-label={t("filters.category")} placeholder={t("filters.anyCategory")} value={category}
          onChange={(v) => push({ category: v, competition: "" })}
          options={[{ value: "", label: t("filters.anyCategory") }, ...options.categories.map((c) => {
            const full = localized(locale, c.name, c.nameTa);
            const [, label, detail] = /^(.*?)\s*\((.*)\)$/.exec(full) ?? [null, full, undefined];
            return { value: c.id, label: label ?? full, detail };
          })]} />
        <Combobox id="filter-event" icon={<Trophy />} active={!!sp.get("competition")} aria-label={t("filters.competition")} placeholder={t("filters.anyEvent")} value={sp.get("competition") ?? ""}
          onChange={(v) => push({ competition: v })}
          options={[{ value: "", label: t("filters.anyEvent") }, ...comps.map((c) => ({ value: c.id, label: localized(locale, c.name, c.nameTa) }))]} />
        <Combobox id="filter-school" slide icon={<School />} active={!!sp.get("school")} aria-label={t("filters.school")} placeholder={t("filters.anySchool")} search={t("filters.schoolSearch")} value={sp.get("school") ?? ""}
          onChange={(v) => push({ school: v })}
          options={[{ value: "", label: t("filters.anySchool") }, ...options.schools.map((x) => ({ value: x, label: x }))]} />
        <Combobox id="filter-status" icon={<CircleCheck />} active={!!sp.get("status")} aria-label={t("filters.status")} placeholder={t("filters.anyStatus")} value={sp.get("status") ?? ""}
          onChange={(v) => push({ status: v })}
          options={[{ value: "", label: t("filters.anyStatus") }, { value: "REGISTERED", label: tc("REGISTERED") }, { value: "WITHDRAWN", label: tc("WITHDRAWN") }]} />
        <Combobox id="filter-source" icon={<FileUp />} active={!!sp.get("source")} aria-label={t("filters.source")} placeholder={t("filters.anySource")} value={sp.get("source") ?? ""}
          onChange={(v) => push({ source: v })}
          options={[{ value: "", label: t("filters.anySource") }, ...(["MANUAL", "IMPORT", "ONLINE"] as const).map((x) => ({ value: x, label: t(`source.${x}`) }))]} />
      </div>
      {active && (
        <Button variant="ghost" size="sm" className="min-h-11 rounded-full" aria-label={t("filters.clear")} title={t("filters.clear")} onClick={() => { clearTimeout(timer.current); setQ(""); const size = sp.get("size"); start(() => router.replace(size ? `${pathname}?size=${size}` : pathname, { scroll: false })); }}>
          <X aria-hidden />
        </Button>
      )}
    </div>
  );
}
