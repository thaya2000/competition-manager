"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { useDuration } from "@/components/time-field";
import { Layers, Medal, Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/states";
import { deleteCompetition } from "@/lib/api/setup";
import type { CategoryNode, CompetitionNode } from "@/lib/api/setup-types";
import { cn } from "@/lib/utils";
import { CompetitionDialog, type SchemeOption } from "./category-dialogs";
import { ConfirmDelete } from "./confirm-delete";
import { EventsOverview } from "./events-overview";
import { useRun } from "./use-run";

const name = (locale: string, en: string, ta: string | null) => (locale === "ta" && ta ? ta : en);

/** One event as a slim row: code, name, what is set so far, how many entered. */
function EventRow({
  comp, locale, threshold, onEdit, onDelete,
}: {
  comp: CompetitionNode;
  locale: string;
  threshold: number;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("setup.competitions");
  const common = useTranslations("common");
  const duration = useDuration();
  const title = name(locale, comp.name, comp.nameTa);
  const suggestHeats = !comp.format && comp.participants > threshold;
  return (
    <Card className="flex w-full items-center gap-3 py-2 pl-3 pr-1">
      <span className="grid h-11 w-12 shrink-0 place-items-center rounded-[10px] bg-primary-soft font-mono text-xs font-bold text-primary" title={comp.code}>{comp.code.slice(0, 3)}</span>
      <div className="min-w-0 flex-1">
        <h3 className="break-words text-base font-semibold leading-snug">{title}</h3>
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
          <span className={cn(!comp.markingScheme && "text-warning")}>{comp.markingScheme ? name(locale, comp.markingScheme.name, comp.markingScheme.nameTa) : t("schemeNone")}</span>
          <span className="nums font-semibold text-foreground">{duration(comp.timeMinutes)}{comp.timePerChild ? ` · ${t("each")}` : ""}</span>
          {comp.format && <span>{t(`format.${comp.format}`)}</span>}
          {suggestHeats && <span className="font-medium text-warning">{t("suggestHeats", { threshold })}</span>}
        </p>
      </div>
      <span className="nums flex shrink-0 items-center gap-1.5 text-sm font-semibold" title={t("participants")}>
        <Users className="size-4 text-muted" aria-hidden />
        <span className="sr-only">{t("participants")}</span>
        {comp.participants}
      </span>
      <div className="flex shrink-0">
        <Button variant="ghost" size="icon" className="size-11" onClick={onEdit} aria-label={`${common("edit")}: ${title}`}><Pencil /></Button>
        <Button variant="ghost" size="icon" className="size-11 text-danger" onClick={onDelete} aria-label={`${common("delete")}: ${title}`}><Trash2 /></Button>
      </div>
    </Card>
  );
}

/** The events of one age category at a time, picked from the row of categories. */
export function EventsBoard({
  editionId, categories, schemes, locale, threshold, initialId,
}: {
  editionId: string;
  categories: CategoryNode[];
  schemes: SchemeOption[];
  locale: string;
  threshold: number;
  initialId: string | null;
}) {
  const t = useTranslations("setup.competitions");
  const router = useRouter();
  const { run, pending } = useRun();
  const [selectedId, setSelectedId] = useState(initialId);
  const [dialog, setDialog] = useState<{ comp?: CompetitionNode; like?: CompetitionNode; categoryId?: string } | null>(null);
  const [remove, setRemove] = useState<CompetitionNode | null>(null);
  const all = selectedId === "all";
  const total = categories.reduce((n, c) => n + c.competitions.length, 0);
  const selected = categories.find((c) => c.id === selectedId) ?? categories[0] ?? null;

  if (!selected) {
    return <EmptyState icon={<Layers />} title={t("noCategoryTitle")} description={t("noCategoryDesc")} actions={<Button asChild size="lg"><Link href="/setup/categories"><Plus /> {t("noCategoryAction")}</Link></Button>} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("pickCategory")}>
        <button type="button" aria-pressed={all} onClick={() => setSelectedId("all")}
          className={cn("press inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold", all ? "border-primary bg-primary text-primary-fg" : "border-border bg-card [@media(hover:hover)]:hover:bg-primary-soft")}>
          <Layers className="size-4" aria-hidden />{t("all")}
          <span className={cn("nums rounded-full px-2 text-xs", all ? "bg-white/20" : "bg-primary-soft text-primary")}>{total}</span>
        </button>
        {categories.map((c) => (
          <button key={c.id} type="button" aria-pressed={!all && c.id === selected.id} onClick={() => setSelectedId(c.id)}
            className={cn("press inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold", !all && c.id === selected.id ? "border-primary bg-primary text-primary-fg" : "border-border bg-card [@media(hover:hover)]:hover:bg-primary-soft")}>
            {name(locale, c.name, c.nameTa)}
            <span className={cn("nums rounded-full px-2 text-xs", !all && c.id === selected.id ? "bg-white/20" : "bg-primary-soft text-primary")}>{c.competitions.length}</span>
          </button>
        ))}
      </div>

      {all && total > 0 ? (
        <EventsOverview categories={categories} locale={locale} onPick={setSelectedId}
          onEdit={(categoryId, comp) => setDialog({ categoryId, comp })} onAdd={(categoryId, like) => setDialog({ categoryId, like })} />
      ) : selected.competitions.length === 0 ? (
        <EmptyState icon={<Medal />} title={t("emptyTitle")} description={t("emptyDesc")} actions={<Button size="lg" onClick={() => setDialog({})}><Plus /> {t("add")}</Button>} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{name(locale, selected.name, selected.nameTa)}</h2>
            <Button size="lg" onClick={() => setDialog({})}><Plus /> {t("add")}</Button>
          </div>
          <ul className="grid gap-2 lg:grid-cols-2">
            {selected.competitions.map((comp) => (
              <li key={comp.id} className="flex">
                <EventRow comp={comp} locale={locale} threshold={threshold} onEdit={() => setDialog({ comp })} onDelete={() => setRemove(comp)} />
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">{t("next")}</p>
        </>
      )}

      {dialog && (
        <CompetitionDialog
          key={dialog.comp?.id ?? `new-${dialog.categoryId}-${dialog.like?.id}`}
          open
          onOpenChange={() => setDialog(null)}
          editionId={editionId}
          categoryId={dialog.categoryId ?? selected.id}
          like={dialog.like}
          schemes={schemes}
          locale={locale}
          competition={dialog.comp ? { ...dialog.comp, markingSchemeId: dialog.comp.markingScheme?.id ?? "" } : undefined}
          onSaved={() => router.refresh()}
        />
      )}
      <ConfirmDelete
        open={!!remove}
        onOpenChange={(o) => !o && setRemove(null)}
        title={t("deleteTitle", { name: remove ? name(locale, remove.name, remove.nameTa) : "" })}
        description={t("deleteDesc")}
        pending={pending}
        onConfirm={() => remove && run(() => deleteCompetition(remove.id), () => { setRemove(null); router.refresh(); }, (r) => { setRemove(null); toast.error(r.error === "hasEntries" ? t("deleteBlocked") : t("deleteFailed")); })}
      />
    </div>
  );
}
