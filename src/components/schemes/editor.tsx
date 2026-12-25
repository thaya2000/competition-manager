"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, Trash2, Info, MessageSquareText, Maximize2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { InfoHint } from "@/components/ui/info-hint";
import { Pill } from "@/components/status-badge";
import { cn } from "@/lib/utils";
import { saveScheme, type SaveResult } from "@/lib/api/setup";
import Link from "next/link";
import { PaperPreview, PhonePreview } from "./preview";
import { criterionSchema, fieldErrors, isLocked, schemeTotal, type SchemeUsage } from "@/domain";

export type EditorCriterion = { id?: string; name: string; nameTa: string; description: string; maxMarks: number; step: number };
type Row = { key: string; id?: string; name: string; nameTa: string; description: string; max: string; step: string };

const toRow = (c: EditorCriterion, key: string): Row => ({ key, id: c.id, name: c.name, nameTa: c.nameTa, description: c.description, max: String(c.maxMarks), step: String(c.step) });
const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
/** One criterion on one line when there is room; the headings above share these columns. */
const COLS = "@xl:grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1fr)_5rem_5rem_2.75rem_2.75rem]";
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

export function SchemeEditor({ schemeId, initial, usage, editionName, editionId }: {
  editionName: string;
  editionId: string;
  schemeId?: string;
  initial: { name: string; nameTa: string; criteria: EditorCriterion[] };
  usage: SchemeUsage;
}) {
  const t = useTranslations("schemes");
  const tPrint = useTranslations("print");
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
  const [view, setView] = useState<"paper" | "phone">("paper");
  const [full, setFull] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const add = () => {
    setAdded(`n${seq}`);
    const last = rows[rows.length - 1];
    setRows((rs) => [...rs, { key: `n${seq}`, name: "", nameTa: "", description: "", max: last?.max ?? "10", step: last?.step ?? "0.1" }]);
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

  const tabs = (
          <div role="group" aria-label={t("preview.title")} className="grid grid-cols-2 gap-1 rounded-[12px] bg-primary-soft/60 p-1">
            {(["paper", "phone"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
                className={cn("press min-h-11 rounded-[9px] px-2 text-sm font-semibold", view === v ? "bg-card text-primary shadow-sm" : "text-muted")}>
                {t(`preview.${v}`)}
              </button>
            ))}
          </div>
  );
  const saveRow = (
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0 text-sm text-muted">
        {dirty ? <span className="text-warning">{t("editor.unsaved")}</span> : usage.competitions > 0 ? t("editor.usedBy", { competitions: usage.competitions }) : null}
      </p>
      <Button type="button" loading={pending} onClick={() => submit(false)} disabled={!dirty && !!schemeId} className="ml-auto h-11 shrink-0">
        {locked ? t("editor.saveCopy") : t("editor.save")}
      </Button>
    </div>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="min-w-0 space-y-6">
        {locked && (
          <div role="note" className="flex gap-3 rounded-[12px] border border-warning/30 bg-warning-soft p-4 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <p>{t("editor.lockedNotice")}</p>
          </div>
        )}

        <Card>
          <CardContent className="grid gap-3 border-b border-border p-4 sm:grid-cols-2">
            <Field label={t("editor.name")} htmlFor={`${uid}-name`} required error={err("name")}>
              <Input id={`${uid}-name`} autoFocus={!schemeId} value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} aria-invalid={!!errors.name} aria-describedby={`${uid}-name-error`} className="text-base" />
            </Field>
            <Field label={t("editor.nameTa")} htmlFor={`${uid}-nameTa`} error={err("nameTa")}>
              <Input id={`${uid}-nameTa`} lang="ta" value={nameTa} onChange={(e) => { setNameTa(e.target.value); setDirty(true); }} className="text-base" />
            </Field>
          </CardContent>
          <CardHeader className="flex-row items-center justify-between gap-3 p-4 pb-2">
            <div className="flex items-center gap-1.5">
              <CardTitle>{t("editor.criteria")}</CardTitle>
              <InfoHint>{t("editor.criteriaHint")}</InfoHint>
            </div>
            <Pill tone="primary" className="nums text-sm"><span aria-live="polite">{t("editor.total", { total: fmt(total) })}</span></Pill>
          </CardHeader>
          <CardContent
            className="@container space-y-2 p-4 pt-0"
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement)) return;
              e.preventDefault();
              add();
            }}
          >
            {rows.length > 0 && (
              <div className={cn("hidden items-center gap-2 px-1 text-xs font-semibold text-muted @xl:grid", COLS)}>
                <span />
                <span>{t("editor.criterionName")} <span aria-hidden className="text-danger">*</span></span>
                <span>{t("editor.criterionNameTa")}</span>
                <span>{t("editor.max")} <span aria-hidden className="text-danger">*</span></span>
                <span className="flex items-center gap-1">{t("editor.step")} <InfoHint>{t("editor.stepHint")}</InfoHint></span>
              </div>
            )}
            {rows.length === 0 && <p role={errors.criteria ? "alert" : undefined} className={cn("rounded-[12px] border border-dashed border-border p-6 text-center text-sm", errors.criteria ? "text-danger" : "text-muted")}>{t("editor.noCriteria")}</p>}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ screenReaderInstructions: { draggable: t("editor.criteriaHint") } }}>
              <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
                <ul className="space-y-1">
                  {rows.map((r, i) => (
                    <CriterionRow key={r.key} autoFocus={r.key === added} row={r} index={i} uid={uid} err={err} onChange={patch} onRemove={remove} />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
            <Button type="button" variant="secondary" onClick={add} className="h-11 w-full border border-dashed border-primary/40"><Plus aria-hidden />{t("editor.add")}</Button>
          </CardContent>
        </Card>

        <div className="xl:hidden">{saveRow}</div>
      </div>

      <aside aria-label={t("preview.title")} className="min-w-0 xl:sticky xl:top-4 xl:self-start">
        <Card>
          <CardContent className="space-y-3 p-3">
            <div className="hidden xl:block">{saveRow}</div>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">{tabs}</div>
              <Button type="button" variant="secondary" size="icon" className="size-11 shrink-0" onClick={() => setFull(true)} aria-label={t("preview.fullScreen")} title={t("preview.fullScreen")}><Maximize2 aria-hidden /></Button>
            </div>
            {view === "paper" && <Button asChild variant="secondary" className="h-11 w-full"><Link href="/setup/mark-sheet"><PenLine aria-hidden />{tPrint("design.change")}</Link></Button>}
            {/* both stay mounted so the marks tried on the judge screen are kept */}
            <div hidden={view !== "paper"}><button type="button" onClick={() => setFull(true)} aria-label={t("preview.fullScreen")} className="mx-auto block w-full max-w-[max(14rem,calc((100dvh-17rem)*0.7))] cursor-zoom-in overflow-hidden rounded-[6px] border border-border bg-white text-left shadow-md"><PaperPreview criteria={parsed.map(sanitize)} editionName={editionName} editionId={editionId} /></button></div>
            <div hidden={view !== "phone"}><PhonePreview criteria={parsed.map(sanitize)} /></div>
          </CardContent>
        </Card>
      </aside>

      <Dialog open={full} onOpenChange={setFull} title={t(`preview.${view}`)} size="xl" className={view === "paper" ? "max-w-[calc(210mm+2.5rem)]" : "max-w-md"}>
        {full && (view === "paper"
          ? <div className="overflow-hidden rounded-[6px] border border-border bg-white shadow-md"><PaperPreview criteria={parsed.map(sanitize)} editionName={editionName} editionId={editionId} /></div>
          : <PhonePreview criteria={parsed.map(sanitize)} />)}
      </Dialog>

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

function CriterionRow({ row, index, uid, err, onChange, onRemove, autoFocus }: {
  autoFocus: boolean; row: Row; index: number; uid: string;
  err: (path: string) => string | undefined;
  onChange: (key: string, p: Partial<Row>) => void;
  onRemove: (key: string) => void;
}) {
  const t = useTranslations("schemes.editor");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.key });
  const id = `${uid}-${row.key}`;
  const path = `criteria.${index}`;
  const [noteOpen, setNoteOpen] = useState(!!row.description);
  const label = "mb-1 block text-xs font-semibold text-muted @xl:sr-only";
  const cell = (field: "name" | "nameTa" | "max" | "step", text: string, errorKey: string, extra: React.ComponentProps<typeof Input> = {}, wrap = "") => {
    const message = err(`${path}.${errorKey}`);
    return (
      <div className={cn("min-w-0", wrap)}>
        <label htmlFor={`${id}-${field}`} className={label}>{text}</label>
        <Input id={`${id}-${field}`} value={row[field]} onChange={(e) => onChange(row.key, { [field]: e.target.value })} aria-invalid={!!message} aria-describedby={message ? `${id}-${field}-error` : undefined} {...extra} className={cn("h-11 text-base", extra.className)} />
        {message && <p id={`${id}-${field}-error`} role="alert" className="mt-1 text-xs text-danger">{message}</p>}
      </div>
    );
  };
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("rounded-[12px] p-1 [@media(hover:hover)]:hover:bg-background", isDragging && "relative z-10 bg-card shadow-lg")}
    >
      <div className={cn("grid grid-cols-2 items-start gap-2", COLS)}>
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t("dragHandle", { n: index + 1 })}
          className="press order-first flex size-11 cursor-grab touch-none items-center justify-center rounded-[8px] text-muted active:cursor-grabbing [@media(hover:hover)]:hover:bg-primary-soft"
        >
          <GripVertical className="size-5" aria-hidden />
        </button>
        <div className="flex justify-end @xl:contents">
          <button
            type="button"
            onClick={() => setNoteOpen((o) => !o)}
            aria-expanded={noteOpen}
            aria-label={t("guidance")}
            title={t("guidance")}
            className={cn("press relative flex size-11 shrink-0 items-center justify-center rounded-[8px] @xl:order-last [@media(hover:hover)]:hover:bg-primary-soft", row.description ? "text-primary" : "text-muted")}
          >
            <MessageSquareText className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onRemove(row.key)}
            aria-label={row.name ? t("remove", { name: row.name }) : t("removeUnnamed", { n: index + 1 })}
            className="press flex size-11 shrink-0 items-center justify-center rounded-[8px] text-muted @xl:order-last [@media(hover:hover)]:hover:bg-danger-soft [@media(hover:hover)]:hover:text-danger"
          >
            <Trash2 className="size-5" aria-hidden />
          </button>
        </div>
        {cell("name", t("criterionName"), "name", { "aria-required": true, autoFocus }, "col-span-2 @xl:col-span-1")}
        {cell("nameTa", t("criterionNameTa"), "nameTa", { lang: "ta" }, "col-span-2 @xl:col-span-1")}
        {cell("max", t("max"), "maxMarks", { inputMode: "decimal", className: "nums", "aria-required": true })}
        {cell("step", t("step"), "step", { inputMode: "decimal", className: "nums", "aria-required": true })}
      </div>
      {(noteOpen || err(`${path}.description`)) && (
        <div className="mt-2 @xl:pl-[3.25rem]">
          <Field label={t("guidance")} htmlFor={`${id}-desc`} error={err(`${path}.description`)}>
            <Textarea id={`${id}-desc`} rows={2} value={row.description} onChange={(e) => onChange(row.key, { description: e.target.value })} className="min-h-16 text-base" />
          </Field>
        </div>
      )}
    </li>
  );
}
