"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Gavel, GripVertical, Layers, Medal, Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/states";
import { Pill } from "@/components/status-badge";
import { deleteCategory, reorderCategories } from "@/server/actions/categories";
import { deleteCompetition } from "@/server/actions/competitions";
import type { CategoryNode, CompetitionNode } from "@/server/queries/setup";
import { CategoryDialog, CompetitionDialog, type SchemeOption } from "./category-dialogs";
import { ConfirmDelete } from "./confirm-delete";
import { useRun } from "./use-run";

const name = (locale: string, en: string, ta: string | null) => (locale === "ta" && ta ? ta : en);

function SortableCategory({ cat, selected, locale, onSelect }: { cat: CategoryNode; selected: boolean; locale: string; onSelect: () => void }) {
  const t = useTranslations("setup.categories");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-stretch rounded-[12px] border bg-card ${isDragging ? "z-10 shadow-[var(--shadow-md)]" : "shadow-sm"} ${selected ? "border-primary ring-1 ring-primary" : "border-border"}`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={t("drag", { name: name(locale, cat.name, cat.nameTa) })}
        className="flex w-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-l-[12px] text-muted active:cursor-grabbing [@media(hover:hover)]:hover:bg-primary-soft"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-5" aria-hidden />
      </button>
      <button type="button" onClick={onSelect} aria-pressed={selected} className="press flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-r-[12px] py-2 pr-4 text-left [@media(hover:hover)]:hover:bg-primary-soft/60">
        <span className="nums inline-flex h-8 min-w-10 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft px-2 font-mono text-xs font-bold text-primary">{cat.code}</span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium">{name(locale, cat.name, cat.nameTa)}</span>
          <span className="block text-xs text-muted">{t("competitionCount", { count: cat.competitions.length })}</span>
        </span>
      </button>
    </li>
  );
}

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
      <p className="text-sm text-muted">{t("schemeLabel")}: <span className="font-medium text-foreground">{name(locale, comp.markingScheme.name, comp.markingScheme.nameTa)}</span></p>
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

export function CategoriesBoard({
  editionId, categories, schemes, locale, threshold,
}: {
  editionId: string;
  categories: CategoryNode[];
  schemes: SchemeOption[];
  locale: string;
  threshold: number;
}) {
  const t = useTranslations("setup.categories");
  const ct = useTranslations("setup.competitions");
  const router = useRouter();
  const { run, pending } = useRun();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const [seen, setSeen] = useState(categories);
  const [catDialog, setCatDialog] = useState<{ cat?: CategoryNode } | null>(null);
  const [compDialog, setCompDialog] = useState<{ comp?: CompetitionNode } | null>(null);
  const [delCat, setDelCat] = useState<CategoryNode | null>(null);
  const [delComp, setDelComp] = useState<CompetitionNode | null>(null);

  // Fresh server data replaces the optimistic order.
  if (seen !== categories) {
    setSeen(categories);
    setOrder(null);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const ordered = order ? order.map((id) => categories.find((c) => c.id === id)).filter((c): c is CategoryNode => !!c) : categories;
  const selected = ordered.find((c) => c.id === selectedId) ?? ordered[0] ?? null;

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = ordered.map((c) => c.id);
    const next = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
    setOrder(next);
    run(
      () => reorderCategories(editionId, next),
      () => router.refresh(),
      () => {
        setOrder(null);
        toast.error(t("reorderFailed"));
      },
    );
  }

  if (ordered.length === 0) {
    return (
      <>
        <EmptyState
          icon={<Layers />}
          title={t("emptyTitle")}
          description={t("emptyDesc")}
          actions={<Button size="lg" onClick={() => setCatDialog({})}><Plus /> {t("add")}</Button>}
        />
        {catDialog && <CategoryDialog open onOpenChange={() => setCatDialog(null)} editionId={editionId} onSaved={(id) => { setSelectedId(id); router.refresh(); }} />}
      </>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <section aria-labelledby="cat-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="cat-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">{t("title")}</h2>
          <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setCatDialog({})}><Plus /> {t("add")}</Button>
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={ordered.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            <ul className="space-y-2">
              {ordered.map((c) => (
                <SortableCategory key={c.id} cat={c} selected={c.id === selected?.id} locale={locale} onSelect={() => setSelectedId(c.id)} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        <p className="text-xs text-muted">{t("dragHint")}</p>
      </section>

      {selected && (
        <section aria-labelledby="comp-heading" className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="comp-heading" className="break-words text-xl font-semibold">{name(locale, selected.name, selected.nameTa)}</h2>
              {selected.description && <p className="text-sm text-muted">{selected.description}</p>}
              <div className="mt-1 flex gap-1 -ml-2">
                <Button variant="ghost" size="sm" className="min-h-11" onClick={() => setCatDialog({ cat: selected })}><Pencil /> {t("edit")}</Button>
                <Button variant="ghost" size="sm" className="min-h-11 text-danger" onClick={() => setDelCat(selected)}><Trash2 /> {t("delete")}</Button>
              </div>
            </div>
            <Button size="lg" onClick={() => setCompDialog({})}><Plus /> {ct("add")}</Button>
          </div>

          {selected.competitions.length === 0 ? (
            <EmptyState
              icon={<Medal />}
              title={ct("emptyTitle")}
              description={ct("emptyDesc")}
              actions={<Button size="lg" onClick={() => setCompDialog({})}><Plus /> {ct("add")}</Button>}
            />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {selected.competitions.map((comp) => (
                <li key={comp.id} className="flex">
                  <div className="flex-1">
                    <CompetitionCard comp={comp} locale={locale} threshold={threshold} onEdit={() => setCompDialog({ comp })} onDelete={() => setDelComp(comp)} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted">{ct("next")}</p>
        </section>
      )}

      {catDialog && (
        <CategoryDialog
          key={catDialog.cat?.id ?? "new"}
          open
          onOpenChange={() => setCatDialog(null)}
          editionId={editionId}
          category={catDialog.cat}
          onSaved={(id) => {
            if (!catDialog.cat) setSelectedId(id);
            router.refresh();
          }}
        />
      )}
      {compDialog && selected && (
        <CompetitionDialog
          key={compDialog.comp?.id ?? "new"}
          open
          onOpenChange={() => setCompDialog(null)}
          categoryId={selected.id}
          schemes={schemes}
          locale={locale}
          competition={compDialog.comp ? { ...compDialog.comp, markingSchemeId: compDialog.comp.markingScheme.id } : undefined}
          onSaved={() => router.refresh()}
        />
      )}
      <ConfirmDelete
        open={!!delCat}
        onOpenChange={(o) => !o && setDelCat(null)}
        title={t("deleteTitle", { name: delCat ? name(locale, delCat.name, delCat.nameTa) : "" })}
        description={t("deleteDesc")}
        pending={pending}
        onConfirm={() => delCat && run(() => deleteCategory(delCat.id), () => { setDelCat(null); setSelectedId(null); router.refresh(); }, (r) => { setDelCat(null); toast.error(r.error === "hasEntries" ? t("deleteBlocked") : t("deleteFailed")); })}
      />
      <ConfirmDelete
        open={!!delComp}
        onOpenChange={(o) => !o && setDelComp(null)}
        title={ct("deleteTitle", { name: delComp ? name(locale, delComp.name, delComp.nameTa) : "" })}
        description={ct("deleteDesc")}
        pending={pending}
        onConfirm={() => delComp && run(() => deleteCompetition(delComp.id), () => { setDelComp(null); router.refresh(); }, (r) => { setDelComp(null); toast.error(r.error === "hasEntries" ? ct("deleteBlocked") : ct("deleteFailed")); })}
      />
    </div>
  );
}
