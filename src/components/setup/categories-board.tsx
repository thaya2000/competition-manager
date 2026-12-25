"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronLeft, ChevronRight, GripVertical, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { deleteCategory, reorderCategories } from "@/lib/api/setup";
import type { CategoryNode } from "@/lib/api/setup-types";
import { pageOf } from "@/domain/pages";
import { parseAge } from "@/domain/age-range";
import { useAgeLabel } from "./age-field";
import { CategoryDialog } from "./category-dialogs";
import { ConfirmDelete } from "./confirm-delete";
import { useRun } from "./use-run";

const name = (locale: string, en: string, ta: string | null) => (locale === "ta" && ta ? ta : en);

const PAGE_SIZE = 10;
const PAGE_BTN = "press nums inline-flex size-9 pointer-coarse:size-11 items-center justify-center rounded-full border border-border bg-card text-sm font-semibold text-primary shadow-sm disabled:opacity-40 [@media(hover:hover)]:hover:bg-primary-soft";

// One grid for the heading and every row, so the columns line up. On phones the age and event count sit under the name.
const COLS = "grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center sm:grid-cols-[2.75rem_5rem_minmax(0,1fr)_11rem_8rem_6rem] lg:grid-cols-[3rem_7rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_7rem]";

function SortableCategory({ cat, locale, onEdit, onDelete }: { cat: CategoryNode; locale: string; onEdit: () => void; onDelete: () => void }) {
  const t = useTranslations("setup.categories");
  const common = useTranslations("common");
  const ageLabel = useAgeLabel();
  const age = parseAge(cat.description);
  const count = cat.competitions.length;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id });
  const code = <span className="nums inline-flex min-w-11 justify-center rounded-[8px] bg-gradient-to-b from-card to-primary-soft px-2 py-0.5 font-mono text-xs font-bold text-primary shadow-sm ring-1 ring-primary/15">{cat.code}</span>;
  const ageChip = age ? <span className="nums inline-block whitespace-nowrap rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">{ageLabel(age)}</span> : <span className="text-xs text-muted">{cat.description || t("noAge")}</span>;
  const events = (
    <Link href={`/setup/events?category=${cat.id}`} className="press inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1 whitespace-nowrap rounded-full px-2 text-sm font-medium [@media(hover:hover)]:hover:bg-primary-soft">
      <span className={count ? "nums" : "text-muted"}>{t("competitionCount", { count })}</span>
      <ChevronRight className="size-4 text-muted" aria-hidden />
    </Link>
  );
  return (
    <li
      ref={setNodeRef}
      role="row"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`${COLS} relative border-b border-border/70 bg-card py-0.5 text-sm last:border-b-0 ${isDragging ? "z-10 rounded-[14px] shadow-[var(--shadow-lg)]" : "transition-shadow [@media(hover:hover)]:hover:z-[1] [@media(hover:hover)]:hover:bg-primary-soft/40 [@media(hover:hover)]:hover:shadow-[var(--shadow-md)]"}`}
    >
      <span role="cell" className="flex justify-center">
        <button
          ref={setActivatorNodeRef}
          type="button"
          aria-label={t("drag", { name: name(locale, cat.name, cat.nameTa) })}
          className="flex size-9 pointer-coarse:size-11 cursor-grab touch-none items-center justify-center rounded-[10px] text-muted active:cursor-grabbing [@media(hover:hover)]:hover:bg-primary-soft"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
      </span>
      <span role="cell" className="hidden sm:block">{code}</span>
      <span role="cell" className="min-w-0 pr-2">
        <span className="block break-words font-semibold">{name(locale, cat.name, cat.nameTa)}</span>
        <span className="flex flex-wrap items-center gap-x-2 sm:hidden">{code}{ageChip}{events}</span>
      </span>
      <span role="cell" className="hidden sm:block">{ageChip}</span>
      <span role="cell" className="hidden sm:block">{events}</span>
      <span role="cell" className="flex justify-end pr-2">
        <Button variant="ghost" size="icon" className="size-9 pointer-coarse:size-11 rounded-full" onClick={onEdit} aria-label={`${common("edit")}: ${cat.name}`}><Pencil /></Button>
        <Button variant="ghost" size="icon" className="size-9 pointer-coarse:size-11 rounded-full text-danger [@media(hover:hover)]:hover:bg-danger-soft" onClick={onDelete} aria-label={`${common("delete")}: ${cat.name}`}><Trash2 /></Button>
      </span>
    </li>
  );
}

export function CategoriesBoard({
  editionId, categories, locale, adding, onAdding,
}: {
  editionId: string;
  categories: CategoryNode[];
  locale: string;
  /** The "add" button lives in the page header, so the page says when the form is open. */
  adding: boolean;
  onAdding: (open: boolean) => void;
}) {
  const t = useTranslations("setup.categories");
  const router = useRouter();
  const { run, pending } = useRun();
  const [page, setPage] = useState(1);
  const [order, setOrder] = useState<string[] | null>(null);
  const [seen, setSeen] = useState(categories);
  const [catDialog, setCatDialog] = useState<{ cat: CategoryNode } | null>(null);
  const [delCat, setDelCat] = useState<CategoryNode | null>(null);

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

  const view = pageOf(ordered, page, PAGE_SIZE);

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
          actions={<Button size="lg" onClick={() => onAdding(true)}><Plus /> {t("add")}</Button>}
        />
        {adding && <CategoryDialog open onOpenChange={() => onAdding(false)} editionId={editionId} onSaved={() => router.refresh()} />}
      </>
    );
  }

  return (
    <section data-full-width className="space-y-3">
      {/* "clip", not "hidden": a hidden box would stop the heading row from sticking. */}
      <div role="table" aria-label={t("title")} className="overflow-clip rounded-[22px] border border-border bg-card shadow-[var(--shadow-lg)]">
        <div role="row" className={`${COLS} sticky top-0 z-20 hidden min-h-9 border-b border-border bg-[color-mix(in_oklab,var(--primary)_8%,var(--card))] py-1 text-xs font-semibold uppercase tracking-wide text-muted shadow-[0_8px_16px_-12px_rgb(25_30_80/0.45)] sm:!grid`}>
          <span role="columnheader" />
          <span role="columnheader">{t("code")}</span>
          <span role="columnheader">{t("colName")}</span>
          <span role="columnheader">{t("age")}</span>
          <span role="columnheader" className="pl-2">{t("colEvents")}</span>
          <span role="columnheader" />
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={view.rows.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            <ul role="rowgroup">
              {view.rows.map((c) => (
                <SortableCategory key={c.id} cat={c} locale={locale} onEdit={() => setCatDialog({ cat: c })} onDelete={() => setDelCat(c)} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        {view.pages > 1 && (
          <nav aria-label={t("pages")} className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-[color-mix(in_oklab,var(--primary)_5%,var(--card))] px-4 py-2">
            <p className="nums text-sm text-muted">{t("showing", { from: view.from, to: view.to, total: view.total })}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" className={PAGE_BTN} disabled={view.page === 1} onClick={() => setPage(view.page - 1)} aria-label={t("prevPage")}><ChevronLeft className="size-4" aria-hidden /></button>
              {Array.from({ length: view.pages }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" onClick={() => setPage(n)} aria-label={t("pageNumber", { page: n })} aria-current={n === view.page ? "page" : undefined}
                  className={n === view.page ? `${PAGE_BTN} !border-transparent !bg-primary !text-primary-fg !shadow-[var(--shadow-md)]` : PAGE_BTN}>{n}</button>
              ))}
              <button type="button" className={PAGE_BTN} disabled={view.page === view.pages} onClick={() => setPage(view.page + 1)} aria-label={t("nextPage")}><ChevronRight className="size-4" aria-hidden /></button>
            </div>
          </nav>
        )}
      </div>
      <p className="text-xs text-muted">{t("dragHint")}</p>

      {(catDialog || adding) && (
        <CategoryDialog
          key={catDialog?.cat?.id ?? "new"}
          open
          onOpenChange={() => { setCatDialog(null); onAdding(false); }}
          editionId={editionId}
          category={catDialog?.cat}
          onSaved={() => { if (!catDialog) setPage(Number.MAX_SAFE_INTEGER); router.refresh(); }}
        />
      )}
      <ConfirmDelete
        open={!!delCat}
        onOpenChange={(o) => !o && setDelCat(null)}
        title={t("deleteTitle", { name: delCat ? name(locale, delCat.name, delCat.nameTa) : "" })}
        description={t("deleteDesc")}
        pending={pending}
        onConfirm={() => delCat && run(() => deleteCategory(delCat.id), () => { setDelCat(null); router.refresh(); }, (r) => { setDelCat(null); toast.error(r.error === "hasEntries" ? t("deleteBlocked") : t("deleteFailed")); })}
      />
    </section>
  );
}
