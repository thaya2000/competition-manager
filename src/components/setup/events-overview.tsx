"use client";

import { Flag, Pencil, Plus, Split, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { categoryColour } from "@/components/category-colours";
import { useDuration } from "@/components/time-field";
import type { CategoryNode, CompetitionNode } from "@/lib/api/setup-types";

const name = (locale: string, en: string, ta: string | null) => (locale === "ta" && ta ? ta : en);

/** Every age group against every event: who has what, how many entered, and what is still missing. */
export function EventsOverview({
  categories, locale, onPick, onEdit, onAdd,
}: {
  categories: CategoryNode[];
  locale: string;
  onPick: (categoryId: string) => void;
  onEdit: (categoryId: string, comp: CompetitionNode) => void;
  onAdd: (categoryId: string, like?: CompetitionNode) => void;
}) {
  const t = useTranslations("setup.competitions");
  const duration = useDuration();
  const groups = categories.map((c) => c.id);
  // one column per event name, in the order first seen
  const columns = [...new Map(categories.flatMap((c) => c.competitions).map((e) => [e.name.trim().toLowerCase(), e])).entries()];
  const head = "sticky top-0 bg-gradient-to-b from-[#d0611c] to-[#b4470f] py-2.5 text-[13px] font-semibold text-white";
  const noScheme = <span aria-hidden className="size-2 shrink-0 rounded-full bg-warning" />;
  return (
    <div className="space-y-2">
      <div className="max-h-[70vh] overflow-auto overscroll-contain rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)]">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <caption className="sr-only">{t("overview")}</caption>
          <thead>
            <tr>
              <th scope="col" className={`${head} left-0 z-30 min-w-32 px-4 text-left`}>{t("pickCategory")}</th>
              {columns.map(([key, e]) => <th key={key} scope="col" className={`${head} z-20 min-w-32 px-2 text-center`}>{name(locale, e.name, e.nameTa)}</th>)}
              <th scope="col" className={`${head} z-20 px-2`}><span className="sr-only">{t("add")}</span></th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.id} className="[&>*]:border-b [&>*]:border-border">
                <th scope="row" className="sticky left-0 z-10 bg-card px-2 text-left">
                  <button type="button" onClick={() => onPick(c.id)} className="press flex min-h-11 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[13px] font-semibold [@media(hover:hover)]:hover:bg-primary-soft">
                    <span aria-hidden className="h-5 w-1 shrink-0 rounded-full" style={{ background: categoryColour(groups, c.id) }} />
                    {name(locale, c.name, c.nameTa)}
                  </button>
                </th>
                {columns.map(([key, sample]) => {
                  const e = c.competitions.find((x) => x.name.trim().toLowerCase() === key);
                  const label = `${name(locale, sample.name, sample.nameTa)}, ${name(locale, c.name, c.nameTa)}`;
                  return (
                    <td key={key} className="p-1">
                      {e ? (
                        <button type="button" onClick={() => onEdit(c.id, e)} aria-label={`${t("editTitle")}: ${label}`}
                          title={e.markingScheme ? name(locale, e.markingScheme.name, e.markingScheme.nameTa) : t("schemeNone")}
                          className="press group flex min-h-11 w-full items-center justify-center gap-2 rounded-[12px] border border-primary/15 bg-primary-soft/60 px-2 [@media(hover:hover)]:hover:border-primary">
                          <span className="nums flex items-center gap-1 font-bold"><Users className="size-3.5 text-muted" aria-hidden />{e.participants}</span>
                          <span className="nums text-xs text-muted">{duration(e.timeMinutes)}{e.timePerChild ? ` · ${t("each")}` : ""}</span>
                          {e.format && (e.format === "SINGLE" ? <Flag className="size-3.5 text-primary" aria-label={t("format.SINGLE")} /> : <Split className="size-3.5 text-primary" aria-label={t("format.HEATS_FINAL")} />)}
                          {!e.markingScheme && noScheme}
                          <Pencil className="hidden size-3.5 text-primary opacity-0 [@media(hover:hover)]:block [@media(hover:hover)]:group-hover:opacity-100" aria-hidden />
                        </button>
                      ) : (
                        <button type="button" onClick={() => onAdd(c.id, sample)} aria-label={`${t("add")}: ${label}`}
                          className="press flex min-h-11 w-full items-center justify-center rounded-[12px] border border-dashed border-border text-muted/60 [@media(hover:hover)]:hover:border-primary [@media(hover:hover)]:hover:text-primary">
                          <Plus className="size-4" aria-hidden />
                        </button>
                      )}
                    </td>
                  );
                })}
                <td className="px-1">
                  <button type="button" onClick={() => onAdd(c.id)} aria-label={`${t("add")}: ${name(locale, c.name, c.nameTa)}`}
                    className="press grid size-11 place-items-center rounded-full text-primary [@media(hover:hover)]:hover:bg-primary-soft"><Plus className="size-5" aria-hidden /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-xs text-muted">
        <li className="flex items-center gap-1.5"><Flag className="size-3.5 text-primary" aria-hidden />{t("format.SINGLE")}</li>
        <li className="flex items-center gap-1.5"><Split className="size-3.5 text-primary" aria-hidden />{t("format.HEATS_FINAL")}</li>
        <li className="flex items-center gap-1.5">{noScheme}{t("schemeNone")}</li>
        <li className="flex items-center gap-1.5"><Plus className="size-3.5" aria-hidden />{t("notAdded")}</li>
      </ul>
    </div>
  );
}
