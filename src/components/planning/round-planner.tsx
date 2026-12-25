"use client";

import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { Lock, Save, Shuffle, Trash2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { distributeHeats } from "@/domain";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { clearPlan, savePlan } from "@/lib/api/planning";
import type { Format, PlanLock } from "@/domain/planning";
import type { PlannerParticipant } from "@/lib/api/planning-types";
import { cn } from "@/lib/utils";
import { ChipView, HeatColumn } from "./heat-board";

type Order = "INDEX" | "SHUFFLE";
type Mode = "count" | "size";
const ERROR_KEYS = ["invalid", "emptyHeat", "notFound", "frozen", "reasonRequired", "participantsChanged", "noScheme"];

export function RoundPlanner(props: {
  competitionId: string;
  participants: PlannerParticipant[];
  threshold: number;
  initialFormat: Format;
  initialAdvance: number;
  initialHeats: string[][];
  initialHeatAdvance: (number | null)[];
  lock: PlanLock;
  initialScheme: string | null;
  schemes: { id: string; name: string }[];
}) {
  const { competitionId, participants, threshold, lock } = props;
  const t = useTranslations("planning");
  const router = useRouter();
  const [pending, start] = useTransition();
  const n = participants.length;
  const byId = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);
  const readOnly = lock === "frozen";

  const [format, setFormat] = useState<Format>(props.initialFormat);
  const [mode, setMode] = useState<Mode>("count");
  const [heatCount, setHeatCount] = useState(Math.max(2, Math.ceil(n / Math.max(threshold, 1))));
  const [targetSize, setTargetSize] = useState(Math.max(2, threshold));
  const [advance, setAdvance] = useState(props.initialAdvance);
  const [order, setOrder] = useState<Order>("INDEX");
  const [seed, setSeed] = useState(1);
  const [spread, setSpread] = useState(true);
  const [reason, setReason] = useState("");
  const [scheme, setScheme] = useState(props.initialScheme ?? "");

  const generate = (f: Format, o: { order?: Order; seed?: number; spread?: boolean } = {}): string[][] => {
    const list = participants.map((p) => ({ id: p.id, indexNumber: p.indexNumber, indexSeq: p.indexSeq, school: p.school }));
    if (f === "SINGLE") return list.length ? [list.map((p) => p.id)] : [];
    return distributeHeats(list, {
      heatCount: mode === "count" ? heatCount : undefined,
      targetSize: mode === "size" ? targetSize : undefined,
      order: o.order ?? order,
      seed: o.seed ?? seed,
      spreadSchools: o.spread ?? spread,
    }).map((h) => h.map((p) => p.id));
  };

  const [heats, setHeats] = useState<string[][]>(() => (props.initialHeats.length ? props.initialHeats : generate(props.initialFormat)));
  const [heatAdvance, setHeatAdvance] = useState<(number | null)[]>(() =>
    props.initialHeats.length ? props.initialHeatAdvance : [],
  );
  const [dirty, setDirty] = useState(props.initialHeats.length === 0);
  const [activeId, setActiveId] = useState<string | null>(null);

  const apply = (next: string[][]) => {
    setHeats(next);
    setHeatAdvance(next.map(() => null));
    setDirty(true);
  };
  const regenerate = (o?: Parameters<typeof generate>[1]) => apply(generate(format, o));

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    if (!e.over) return;
    const to = Number(String(e.over.id).replace("heat-", ""));
    const id = String(e.active.id);
    const from = heats.findIndex((h) => h.includes(id));
    if (Number.isNaN(to) || from < 0 || from === to) return;
    const next = heats.map((h, i) => (i === from ? h.filter((x) => x !== id) : i === to ? [...h, id] : h));
    next[to].sort((a, b) => (byId.get(a)?.indexSeq ?? 0) - (byId.get(b)?.indexSeq ?? 0));
    setHeats(next);
    setDirty(true);
  };

  const sizes = heats.map((h) => h.length);
  const unbalanced = sizes.length > 1 && Math.max(...sizes) - Math.min(...sizes) > 1;
  const hasPlan = props.initialHeats.length > 0;

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okMsg: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast.success(okMsg);
        setDirty(false);
        setReason("");
        router.refresh();
      } else toast.error(t(`errors.${ERROR_KEYS.includes(r.error) ? r.error : "invalid"}`));
    });

  const save = () =>
    run(
      () =>
        savePlan({
          competitionId,
          markingSchemeId: scheme || undefined,
          format,
          advancePerHeat: format === "HEATS_FINAL" ? advance : null,
          heatAdvance: format === "HEATS_FINAL" ? heatAdvance.concat(heats.map(() => null)).slice(0, heats.length) : undefined,
          heats,
          reason: reason.trim() || undefined,
          options: { mode, heatCount, targetSize, order, seed: order === "SHUFFLE" ? seed : undefined, spread },
        }),
      t("planner.saved"),
    );

  const needReason = lock === "seated" && !reason.trim();

  if (n === 0) return null;

  return (
    <div className="space-y-5">
      {readOnly && (
        <div role="status" className="flex items-start gap-3 rounded-[12px] border border-warning/30 bg-warning-soft px-4 py-3 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <p>{t("planner.frozen")}</p>
        </div>
      )}
      {lock === "seated" && (
        <div className="space-y-3 rounded-[12px] border border-warning/30 bg-warning-soft px-4 py-3 text-sm">
          <p className="flex items-start gap-3">
            <Lock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            {t("planner.seatedWarning")}
          </p>
          <Field label={t("planner.reason")} htmlFor="plan-reason" required={lock === "seated"} hint={t("planner.reasonHint")}>
            <Textarea id="plan-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="min-h-16 bg-card" />
          </Field>
        </div>
      )}

      <fieldset disabled={readOnly || pending} className="min-w-0 rounded-[12px] border border-border bg-card p-4 shadow-sm sm:p-5">
        <legend className="sr-only">{t("planner.settings")}</legend>
        <div className="space-y-4">
          <div className="max-w-md">
            <Field label={t("planner.scheme")} htmlFor="plan-scheme" required hint={t("planner.schemeHint")}>
              <Select id="plan-scheme" className="h-11" value={scheme} onChange={(e) => { setScheme(e.target.value); setDirty(true); }} aria-invalid={!scheme}>
                <option value="" disabled>{t("planner.schemePick")}</option>
                {props.schemes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            {props.schemes.length === 0 && <p className="mt-1.5 text-sm text-warning">{t("planner.noSchemes")} <Link href="/setup/schemes" className="font-semibold underline">{t("planner.createScheme")}</Link></p>}
          </div>
          <div>
            <p id="fmt-label" className="mb-1.5 text-sm font-medium">{t("planner.format")}</p>
            <div role="radiogroup" aria-labelledby="fmt-label" className="grid max-w-md grid-cols-2 gap-1 rounded-[10px] bg-background p-1">
              {(["SINGLE", "HEATS_FINAL"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={format === f}
                  disabled={f === "HEATS_FINAL" && n < 2}
                  onClick={() => {
                    setFormat(f);
                    apply(generate(f));
                  }}
                  className={cn(
                    "press min-h-11 rounded-[8px] px-3 text-sm font-medium disabled:opacity-40",
                    format === f ? "bg-card text-primary shadow-sm" : "text-muted",
                  )}
                >
                  {t(`format.${f}`)}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {t("planner.suggestion", { threshold, format: t(`format.${n > threshold ? "HEATS_FINAL" : "SINGLE"}`) })}
            </p>
          </div>

          {format === "HEATS_FINAL" && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={t("planner.splitBy")} htmlFor="mode">
                <Select id="mode" value={mode} onChange={(e) => setMode(e.target.value as Mode)} className="h-11">
                  <option value="count">{t("planner.byCount")}</option>
                  <option value="size">{t("planner.bySize")}</option>
                </Select>
              </Field>
              {mode === "count" ? (
                <Field label={t("planner.heatCount")} htmlFor="heat-count">
                  <Input id="heat-count" type="number" inputMode="numeric" min={2} max={Math.max(n, 2)} value={heatCount} className="h-11"
                    onChange={(e) => setHeatCount(Math.max(2, Math.floor(Number(e.target.value)) || 2))} />
                </Field>
              ) : (
                <Field label={t("planner.targetSize")} htmlFor="target-size">
                  <Input id="target-size" type="number" inputMode="numeric" min={2} value={targetSize} className="h-11"
                    onChange={(e) => setTargetSize(Math.max(2, Math.floor(Number(e.target.value)) || 2))} />
                </Field>
              )}
              <Field label={t("planner.advance")} htmlFor="advance" hint={t("planner.advanceHint")}>
                <Input id="advance" type="number" inputMode="numeric" min={1} value={advance} className="h-11"
                  onChange={(e) => { setAdvance(Math.max(1, Math.floor(Number(e.target.value)) || 1)); setDirty(true); }} />
              </Field>
              <Field label={t("planner.distribution")} htmlFor="order">
                <Select id="order" value={order} className="h-11"
                  onChange={(e) => { const o = e.target.value as Order; setOrder(o); regenerate({ order: o }); }}>
                  <option value="INDEX">{t("planner.byIndex")}</option>
                  <option value="SHUFFLE">{t("planner.shuffle")}</option>
                </Select>
              </Field>
              <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2 lg:col-span-4">
                <input
                  type="checkbox"
                  checked={spread}
                  onChange={(e) => { setSpread(e.target.checked); regenerate({ spread: e.target.checked }); }}
                  className="size-5 accent-[var(--primary)]"
                />
                <span>
                  <span className="font-medium">{t("planner.spread")}</span>
                  <span className="block text-xs text-muted">{t("planner.spreadHint")}</span>
                </span>
              </label>
              <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
                <Button type="button" variant="secondary" onClick={() => regenerate()}>
                  <Wand2 aria-hidden /> {t("planner.generate")}
                </Button>
                {order === "SHUFFLE" && (
                  <Button type="button" variant="secondary" onClick={() => { const s = Math.floor(Math.random() * 1_000_000) + 1; setSeed(s); regenerate({ seed: s }); }}>
                    <Shuffle aria-hidden /> {t("planner.reshuffle")}
                    <span className="nums text-xs text-muted">#{seed}</span>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted" aria-live="polite">
          {t("planner.summary", { participants: n, heats: heats.length, min: Math.min(...sizes, n), max: Math.max(...sizes, 0) })}
          {unbalanced && <span className="ml-2 font-medium text-warning">{t("planner.unbalanced")}</span>}
        </p>
        {format === "HEATS_FINAL" && !readOnly && <p className="text-xs text-muted">{t("planner.dragHint")}</p>}
      </div>

      <DndContext
        sensors={sensors}
        onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
          {heats.map((ids, i) => (
            <HeatColumn
              key={i}
              index={i}
              members={ids.map((id) => byId.get(id)).filter((p): p is PlannerParticipant => !!p)}
              disabled={readOnly || pending || format === "SINGLE"}
              showAdvance={format === "HEATS_FINAL"}
              advanceOverride={heatAdvance[i] ?? null}
              defaultAdvance={advance}
              onAdvance={(v) => { setHeatAdvance((prev) => { const c = heats.map((_, k) => prev[k] ?? null); c[i] = v; return c; }); setDirty(true); }}
              single={format === "SINGLE"}
            />
          ))}
        </div>
        <DragOverlay>{activeId && byId.get(activeId) ? <ChipView p={byId.get(activeId)!} className="shadow-lg ring-2 ring-primary" /> : null}</DragOverlay>
      </DndContext>

      <div className="pb-safe sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/90 px-4 pt-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:pt-0 sm:backdrop-blur-none">
        <div>
          {hasPlan && !readOnly && (
            <Button
              type="button"
              variant="ghost"
              disabled={pending || (lock === "seated" && !reason.trim())}
              onClick={() => { if (window.confirm(t("planner.clearConfirm"))) run(() => clearPlan({ competitionId, reason: reason.trim() || undefined }), t("planner.cleared")); }}
            >
              <Trash2 aria-hidden /> {t("planner.clear")}
            </Button>
          )}
        </div>
        <div className="flex items-center gap-3">
          {dirty && !pending && <span className="text-xs text-muted">{t("planner.unsaved")}</span>}
          <Button type="button" size="lg" onClick={save} loading={pending} disabled={readOnly || needReason || heats.length === 0}>
            <Save aria-hidden /> {t("planner.save")}
          </Button>
        </div>
      </div>
    </div>
  );
}
