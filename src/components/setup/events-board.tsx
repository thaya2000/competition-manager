"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Gavel, Layers, Medal, Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/states";
import { Pill } from "@/components/status-badge";
import { deleteCompetition } from "@/lib/api/setup";
import type { CategoryNode, CompetitionNode } from "@/lib/api/setup-types";
import { cn } from "@/lib/utils";
import { CompetitionDialog, type SchemeOption } from "./category-dialogs";
import { ConfirmDelete } from "./confirm-delete";
import { useRun } from "./use-run";

const name = (locale: string, en: string, ta: string | null) => (locale === "ta" && ta ? ta : en);

function CompetitionCard({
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
  const suggestHeats = !comp.format && comp.participants > threshold;
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-muted">{comp.code}</p>
          <h3 className="break-words text-base font-semibold">{name(locale, comp.name, comp.nameTa)}</h3>
          {locale !== "ta" && comp.nameTa && <p lang="ta" className="break-words text-sm text-muted">{comp.nameTa}</p>}
          {locale === "ta" && <p className="break-words text-sm text-muted">{comp.name}</p>}
        </div>
        <div className="-mr-2 -mt-2 flex shrink-0">
          <Button variant="ghost" size="icon" className="size-11" onClick={onEdit} aria-label={`${common("edit")}: ${comp.name}`}><Pencil /></Button>
          <Button variant="ghost" size="icon" className="size-11 text-danger" onClick={onDelete} aria-label={`${common("delete")}: ${comp.name}`}><Trash2 /></Button>
        </div>
      </div>
      <p className="text-sm text-muted">{t("schemeLabel")}: <span className={cn("font-medium", comp.markingScheme ? "text-foreground" : "text-warning")}>{comp.markingScheme ? name(locale, comp.markingScheme.name, comp.markingScheme.nameTa) : t("schemeLater")}</span></p>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          { icon: <Medal className="size-4" aria-hidden />, label: t("winnerPlaces"), value: comp.winnerPlaces },
          { icon: <Gavel className="size-4" aria-hidden />, label: t("judgesShort"), value: comp.defaultJudges },
          { icon: <Users className="size-4" aria-hidden />, label: t("participants"), value: comp.participants },
        ].map((s) => (
          <div key={s.label} className="rounded-[8px] bg-primary-soft/60 px-2 py-2">
            <dt className="flex items-center justify-center gap-1 text-xs text-muted">{s.icon}<span>{s.label}</span></dt>
            <dd className="nums mt-0.5 text-lg font-semibold">{s.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        <Pill tone={comp.format ? "primary" : "neutral"}>{comp.format ? t(`format.${comp.format}`) : t("format.undecided")}</Pill>
        {suggestHeats && <Pill tone="warning">{t("suggestHeats", { threshold })}</Pill>}
      </div>
    </Card>
  );
}

/** The events of one age category at a time, picked from the row of categories. */
export function EventsBoard({
  categories, schemes, locale, threshold, initialId,
}: {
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
  const [dialog, setDialog] = useState<{ comp?: CompetitionNode } | null>(null);
  const [remove, setRemove] = useState<CompetitionNode | null>(null);
  const selected = categories.find((c) => c.id === selectedId) ?? categories[0] ?? null;

  if (!selected) {
    return <EmptyState icon={<Layers />} title={t("noCategoryTitle")} description={t("noCategoryDesc")} actions={<Button asChild size="lg"><Link href="/setup/categories"><Plus /> {t("noCategoryAction")}</Link></Button>} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("pickCategory")}>
        {categories.map((c) => (
          <button key={c.id} type="button" aria-pressed={c.id === selected.id} onClick={() => setSelectedId(c.id)}
            className={cn("press inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold", c.id === selected.id ? "border-primary bg-primary text-primary-fg" : "border-border bg-card [@media(hover:hover)]:hover:bg-primary-soft")}>
            {name(locale, c.name, c.nameTa)}
            <span className={cn("nums rounded-full px-2 text-xs", c.id === selected.id ? "bg-white/20" : "bg-primary-soft text-primary")}>{c.competitions.length}</span>
          </button>
        ))}
      </div>

      {selected.competitions.length === 0 ? (
        <EmptyState icon={<Medal />} title={t("emptyTitle")} description={t("emptyDesc")} actions={<Button size="lg" onClick={() => setDialog({})}><Plus /> {t("add")}</Button>} />
      ) : (
        <>
          <div className="flex justify-end"><Button size="lg" onClick={() => setDialog({})}><Plus /> {t("add")}</Button></div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {selected.competitions.map((comp) => (
              <li key={comp.id} className="flex">
                <div className="flex-1">
                  <CompetitionCard comp={comp} locale={locale} threshold={threshold} onEdit={() => setDialog({ comp })} onDelete={() => setRemove(comp)} />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">{t("next")}</p>
        </>
      )}

      {dialog && (
        <CompetitionDialog
          key={dialog.comp?.id ?? "new"}
          open
          onOpenChange={() => setDialog(null)}
          categoryId={selected.id}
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
