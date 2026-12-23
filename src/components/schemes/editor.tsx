"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, Trash2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Pill } from "@/components/status-badge";
import { cn } from "@/lib/utils";
import { saveScheme, type SaveResult } from "@/lib/api/setup";
import { PaperPreview, PhonePreview } from "./preview";
import { criterionSchema, fieldErrors, isLocked, schemeTotal, type SchemeUsage } from "@/domain";

export type EditorCriterion = { id?: string; name: string; nameTa: string; description: string; maxMarks: number; step: number };
type Row = { key: string; id?: string; name: string; nameTa: string; description: string; max: string; step: string };

const toRow = (c: EditorCriterion, key: string): Row => ({ key, id: c.id, name: c.name, nameTa: c.nameTa, description: c.description, max: String(c.maxMarks), step: String(c.step) });
const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

export function SchemeEditor({ schemeId, initial, usage }: {
  schemeId?: string;
  initial: { name: string; nameTa: string; criteria: EditorCriterion[] };
  usage: SchemeUsage;
}) {
  const t = useTranslations("schemes");
  const router = useRouter();
  const uid = useId();
  const [pending, start] = useTransition();
  const [name, setName] = useState(initial.name);
  const [nameTa, setNameTa] = useState(initial.nameTa);
  const [rows, setRows] = useState<Row[]>(() => initial.criteria.map((c, i) => toRow(c, `r${i}`)));
  const [seq, setSeq] = useState(initial.criteria.length);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [copyAsk, setCopyAsk] = useState<Extract<SaveResult, { error: "needsCopy" }> | null>(null);

  const locked = isLocked(usage);
  const parsed = useMemo(
    () => rows.map((r) => ({ key: r.key, name: r.name, nameTa: r.nameTa, description: r.description, maxMarks: num(r.max), step: num(r.step) })),
    [rows],
  );
  const total = schemeTotal(parsed.map((p) => ({ maxMarks: p.maxMarks })));
  const err = (path: string) => (errors[path] ? t(`errors.${errors[path]}` as "errors.invalid") : undefined);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const patch = (key: string, p: Partial<Row>) => { setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r))); setDirty(true); };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setRows((rs) => arrayMove(rs, rs.findIndex((r) => r.key === active.id), rs.findIndex((r) => r.key === over.id)));
    setDirty(true);
  };
  const add = () => {
    const last = rows[rows.length - 1];
    setRows((rs) => [...rs, { key: `n${seq}`, name: "", nameTa: "", description: "", max: last?.max ?? "10", step: last?.step ?? "0.5" }]);
    setSeq((s) => s + 1);
    setDirty(true);
  };
  const remove = (key: string) => { setRows((rs) => rs.filter((r) => r.key !== key)); setDirty(true); };

  function submit(confirmCopy: boolean) {
    // Client-side check gives instant inline errors; the server repeats it.
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = "nameRequired";
    if (rows.length === 0) local.criteria = "criteriaRequired";
    parsed.forEach((p, i) => {
      const r = criterionSchema.safeParse(p);
      if (!r.success) for (const [k, v] of Object.entries(fieldErrors(r.error))) local[`criteria.${i}.${k}`] ??= v;
    });
    setErrors(local);
    if (Object.keys(local).length) { toast.error(t("errors.invalid")); return; }

    start(async () => {
      const res = await saveScheme({
        id: schemeId, name, nameTa, confirmCopy,
        criteria: rows.map((r, i) => ({ id: r.id, name: parsed[i].name, nameTa: r.nameTa, description: r.description, maxMarks: parsed[i].maxMarks, step: parsed[i].step })),
      });
      if (res.ok) {
        setCopyAsk(null);
        setDirty(false);
        toast.success(res.copied ? t("editor.savedCopy", { competitions: res.repointedCompetitions }) : t("editor.saved"));
        if (res.id !== schemeId) router.replace(`/setup/schemes/edit?id=${res.id}`);
        else router.refresh();
      } else if (res.error === "needsCopy") setCopyAsk(res);
      else if (res.error === "invalid") { setErrors(res.fieldErrors); toast.error(t("errors.invalid")); }
      else toast.error(t(`errors.${res.error}`));
    });
  }

  const sortableIds = rows.map((r) => r.key);
  const title = name || t("newTitle");

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="min-w-0 space-y-6">
        {locked && (
          <div role="note" className="flex gap-3 rounded-[12px] border border-warning/30 bg-warning-soft p-4 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <p>{t("editor.lockedNotice")}</p>
          </div>
        )}

        <Card>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label={t("editor.name")} htmlFor={`${uid}-name`} required error={err("name")}>
              <Input id={`${uid}-name`} value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} aria-invalid={!!errors.name} aria-describedby={`${uid}-name-error`} className="text-base" />
            </Field>
            <Field label={t("editor.nameTa")} htmlFor={`${uid}-nameTa`} error={err("nameTa")}>
              <Input id={`${uid}-nameTa`} lang="ta" value={nameTa} onChange={(e) => { setNameTa(e.target.value); setDirty(true); }} className="text-base" />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>{t("editor.criteria")}</CardTitle>
              <p className="mt-0.5 text-sm text-muted">{t("editor.criteriaHint")}</p>
            </div>
            <Pill tone="primary" className="nums text-sm"><span aria-live="polite">{t("editor.total", { total: fmt(total) })}</span></Pill>
          </CardHeader>
          <CardContent className="space-y-3">
            {rows.length === 0 && <p role={errors.criteria ? "alert" : undefined} className={cn("rounded-[12px] border border-dashed border-border p-6 text-center text-sm", errors.criteria ? "text-danger" : "text-muted")}>{t("editor.noCriteria")}</p>}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ screenReaderInstructions: { draggable: t("editor.criteriaHint") } }}>
              <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
                <ul className="space-y-3">
                  {rows.map((r, i) => (
                    <CriterionRow key={r.key} row={r} index={i} uid={uid} err={err} onChange={patch} onRemove={remove} />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
            <Button type="button" variant="secondary" onClick={add} className="w-full sm:w-auto"><Plus aria-hidden />{t("editor.add")}</Button>
          </CardContent>
        </Card>

        <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-card/95 p-3 shadow-md backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="min-w-0 text-sm text-muted">
            {dirty ? <span className="text-warning">{t("editor.unsaved")}</span> : usage.competitions > 0 ? t("editor.usedBy", { competitions: usage.competitions }) : t("editor.next")}
          </div>
          <Button type="button" size="lg" loading={pending} onClick={() => submit(false)} disabled={!dirty && !!schemeId} className="min-h-11">
            {locked ? t("editor.saveCopy") : t("editor.save")}
          </Button>
        </div>
      </div>

      <aside aria-label={t("preview.title")} className="min-w-0 space-y-6 xl:sticky xl:top-4 xl:self-start">
        <h2 className="text-base font-semibold">{t("preview.title")}</h2>
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">{t("preview.paper")}</p>
          <PaperPreview criteria={parsed.map(sanitize)} title={title} />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">{t("preview.phone")}</p>
          <PhonePreview criteria={parsed.map(sanitize)} />
        </div>
      </aside>

      <Dialog
        open={!!copyAsk}
        onOpenChange={(o) => !o && setCopyAsk(null)}
        title={t("copyDialog.title")}
        description={copyAsk ? t("copyDialog.body", { marked: copyAsk.usage.lockedCompetitions + copyAsk.usage.lockedRounds }) : undefined}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setCopyAsk(null)}>{t("copyDialog.cancel")}</Button>
            <Button type="button" loading={pending} onClick={() => submit(true)}>{t("copyDialog.confirm")}</Button>
          </>
        }
      >
        {copyAsk && <p className="text-sm">{t("copyDialog.repoint", { competitions: copyAsk.repoint.competitions, rounds: copyAsk.repoint.rounds })}</p>}
      </Dialog>
    </div>
  );
}

function sanitize(p: { key: string; name: string; nameTa: string; description: string; maxMarks: number; step: number }) {
  return { ...p, maxMarks: Number.isFinite(p.maxMarks) && p.maxMarks > 0 ? p.maxMarks : 0, step: Number.isFinite(p.step) && p.step > 0 ? p.step : 1 };
}

function CriterionRow({ row, index, uid, err, onChange, onRemove }: {
  row: Row; index: number; uid: string;
  err: (path: string) => string | undefined;
  onChange: (key: string, p: Partial<Row>) => void;
  onRemove: (key: string) => void;
}) {
  const t = useTranslations("schemes.editor");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.key });
  const id = `${uid}-${row.key}`;
  const path = `criteria.${index}`;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("rounded-[12px] border border-border bg-background p-3 sm:p-4", isDragging && "relative z-10 shadow-lg")}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t("dragHandle", { n: index + 1 })}
          className="press -ml-1 flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-[8px] text-muted active:cursor-grabbing [@media(hover:hover)]:hover:bg-primary-soft"
        >
          <GripVertical className="size-5" aria-hidden />
        </button>
        <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
          <Field label={t("criterionName")} htmlFor={`${id}-name`} required error={err(`${path}.name`)}>
            <Input id={`${id}-name`} value={row.name} onChange={(e) => onChange(row.key, { name: e.target.value })} aria-invalid={!!err(`${path}.name`)} aria-describedby={`${id}-name-error`} className="text-base" />
          </Field>
          <Field label={t("criterionNameTa")} htmlFor={`${id}-nameTa`} error={err(`${path}.nameTa`)}>
            <Input id={`${id}-nameTa`} lang="ta" value={row.nameTa} onChange={(e) => onChange(row.key, { nameTa: e.target.value })} className="text-base" />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t("guidance")} htmlFor={`${id}-desc`} error={err(`${path}.description`)}>
              <Textarea id={`${id}-desc`} rows={2} value={row.description} onChange={(e) => onChange(row.key, { description: e.target.value })} className="min-h-16 text-base" />
            </Field>
          </div>
          <Field label={t("max")} htmlFor={`${id}-max`} required error={err(`${path}.maxMarks`)}>
            <Input id={`${id}-max`} inputMode="decimal" value={row.max} onChange={(e) => onChange(row.key, { max: e.target.value })} aria-invalid={!!err(`${path}.maxMarks`)} aria-describedby={`${id}-max-error`} className="nums text-base" />
          </Field>
          <Field label={t("step")} htmlFor={`${id}-step`} required error={err(`${path}.step`)}>
            <Input id={`${id}-step`} inputMode="decimal" value={row.step} onChange={(e) => onChange(row.key, { step: e.target.value })} aria-invalid={!!err(`${path}.step`)} aria-describedby={`${id}-step-error`} className="nums text-base" />
          </Field>
        </div>
        <button
          type="button"
          onClick={() => onRemove(row.key)}
          aria-label={row.name ? t("remove", { name: row.name }) : t("removeUnnamed", { n: index + 1 })}
          className="press flex size-11 shrink-0 items-center justify-center rounded-[8px] text-muted [@media(hover:hover)]:hover:bg-danger-soft [@media(hover:hover)]:hover:text-danger"
        >
          <Trash2 className="size-5" aria-hidden />
        </button>
      </div>
    </li>
  );
}
