"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronRight, GripVertical, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { deleteCategory, reorderCategories } from "@/lib/api/setup";
import type { CategoryNode } from "@/lib/api/setup-types";
import { parseAge } from "@/domain/age-range";
import { useAgeLabel } from "./age-field";
import { CategoryDialog } from "./category-dialogs";
import { ConfirmDelete } from "./confirm-delete";
import { useRun } from "./use-run";

const name = (locale: string, en: string, ta: string | null) => (locale === "ta" && ta ? ta : en);

function SortableCategory({ cat, locale, onEdit, onDelete }: { cat: CategoryNode; locale: string; onEdit: () => void; onDelete: () => void }) {
  const t = useTranslations("setup.categories");
  const common = useTranslations("common");
  const ageLabel = useAgeLabel();
  const age = parseAge(cat.description);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-stretch rounded-[16px] border border-border bg-card ${isDragging ? "z-10 shadow-[var(--shadow-md)]" : "shadow-sm"}`}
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
      <Link href={`/setup/events?category=${cat.id}`} className="press flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 pr-2 [@media(hover:hover)]:hover:bg-primary-soft/60">
        <span className="nums inline-flex h-9 min-w-11 shrink-0 items-center justify-center rounded-[10px] bg-primary-soft px-2 font-mono text-xs font-bold text-primary">{cat.code}</span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium">{name(locale, cat.name, cat.nameTa)}</span>
          <span className="block text-xs text-muted">{t("competitionCount", { count: cat.competitions.length })}</span>
          {age && <span className="nums mt-1 inline-block rounded-full bg-primary-soft px-3 py-0.5 text-xs font-semibold text-primary">{ageLabel(age)}</span>}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
      </Link>
      <div className="flex shrink-0 items-center pr-1">
        <Button variant="ghost" size="icon" className="size-11" onClick={onEdit} aria-label={`${common("edit")}: ${cat.name}`}><Pencil /></Button>
        <Button variant="ghost" size="icon" className="size-11 text-danger" onClick={onDelete} aria-label={`${common("delete")}: ${cat.name}`}><Trash2 /></Button>
      </div>
    </li>
  );
}

export function CategoriesBoard({
  editionId, categories, locale,
}: {
  editionId: string;
  categories: CategoryNode[];
  locale: string;
}) {
  const t = useTranslations("setup.categories");
  const router = useRouter();
  const { run, pending } = useRun();
  const [order, setOrder] = useState<string[] | null>(null);
  const [seen, setSeen] = useState(categories);
  const [catDialog, setCatDialog] = useState<{ cat?: CategoryNode } | null>(null);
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
        {catDialog && <CategoryDialog open onOpenChange={() => setCatDialog(null)} editionId={editionId} onSaved={() => router.refresh()} />}
      </>
    );
  }

  return (
    <section className="max-w-2xl space-y-3">
      <div className="flex justify-end">
        <Button size="lg" onClick={() => setCatDialog({})}><Plus /> {t("add")}</Button>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ordered.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-2">
            {ordered.map((c) => (
              <SortableCategory key={c.id} cat={c} locale={locale} onEdit={() => setCatDialog({ cat: c })} onDelete={() => setDelCat(c)} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <p className="text-xs text-muted">{t("dragHint")}</p>

      {catDialog && (
        <CategoryDialog
          key={catDialog.cat?.id ?? "new"}
          open
          onOpenChange={() => setCatDialog(null)}
          editionId={editionId}
          category={catDialog.cat}
          onSaved={() => router.refresh()}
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
