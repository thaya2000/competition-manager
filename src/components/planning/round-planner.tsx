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
import { Flag, Lock, Save, Shuffle, Split, Trash2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { distributeHeats } from "@/domain";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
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
  next?: React.ReactNode;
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

  const step = (num: number, label: string, children: React.ReactNode) => (
    <section className="space-y-2.5">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden className="nums flex size-6 items-center justify-center rounded-full bg-gradient-to-br from-[#6d75f6] to-[#4338ca] text-xs text-white">{num}</span>
        {label}
      </h2>
      {children}
    </section>
  );
  const segment = <V extends string>(id: string, label: string, value: V, options: { v: V; text: string; icon?: React.ReactNode; disabled?: boolean }[], onPick: (v: V) => void) => (
    <div role="radiogroup" id={id} aria-label={label} className="grid grid-cols-2 gap-1 rounded-[14px] bg-background p-1">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          disabled={o.disabled}
          onClick={() => onPick(o.v)}
          className={cn(
            "press flex min-h-11 items-center justify-center gap-1.5 rounded-[11px] px-2 text-sm font-semibold leading-tight disabled:opacity-40",
            value === o.v ? "bg-gradient-to-br from-[#6d75f6] to-[#4338ca] text-white shadow-[var(--shadow-md)]" : "text-muted",
          )}
        >
          {o.icon}
          {o.text}
        </button>
      ))}
    </div>
  );
  const heatsMode = format === "HEATS_FINAL";

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-[26rem]">
      <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:flex-row">
        <fieldset disabled={readOnly || pending} className="mac-scroll min-w-0 rounded-[20px] border border-border/60 bg-card p-4 shadow-[var(--shadow-md)] lg:w-[19rem] lg:shrink-0 lg:overflow-y-auto">
          <legend className="sr-only">{t("planner.settings")}</legend>
          <div className="space-y-3.5">
            {readOnly && (
              <p role="status" className="flex items-start gap-2 rounded-[12px] border border-warning/30 bg-warning-soft px-3 py-2 text-sm">
                <Lock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                {t("planner.frozen")}
              </p>
            )}
            {lock === "seated" && (
              <div className="space-y-2 rounded-[12px] border border-warning/30 bg-warning-soft px-3 py-2 text-sm">
                <p className="flex items-start gap-2">
                  <Lock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  {t("planner.seatedWarning")}
                </p>
                <Field label={t("planner.reason")} htmlFor="plan-reason" required hint={t("planner.reasonHint")}>
                  <Textarea id="plan-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="min-h-16 bg-card" />
                </Field>
              </div>
            )}
            {step(1, t("planner.scheme"), (
              <>
                <Select id="plan-scheme" aria-label={t("planner.scheme")} aria-required className="h-11" value={scheme} onChange={(e) => { setScheme(e.target.value); setDirty(true); }} aria-invalid={!scheme}>
                  <option value="" disabled>{t("planner.schemePick")}</option>
                  {props.schemes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
                {props.schemes.length === 0 && <p className="text-xs text-warning">{t("planner.noSchemes")} <Link href="/setup/schemes" className="font-semibold underline">{t("planner.createScheme")}</Link></p>}
              </>
            ))}
            {step(2, t("planner.format"), (
              <>
                {segment("fmt", t("planner.format"), format, [
                  { v: "SINGLE" as Format, text: t("format.SINGLE"), icon: <Flag className="size-4" aria-hidden /> },
                  { v: "HEATS_FINAL" as Format, text: t("format.HEATS_FINAL"), icon: <Split className="size-4" aria-hidden />, disabled: n < 2 },
                ], (f) => { setFormat(f); apply(generate(f)); })}
                <p className="text-xs text-muted">{t("planner.suggestion", { threshold, format: t(`format.${n > threshold ? "HEATS_FINAL" : "SINGLE"}`) })}</p>
              </>
            ))}
            {heatsMode && step(3, t("planner.heats"), (
              <div className="space-y-3">
                {segment("mode", t("planner.splitBy"), mode, [
                  { v: "count" as Mode, text: t("planner.byCount") },
                  { v: "size" as Mode, text: t("planner.bySize") },
                ], setMode)}
                <div className="grid grid-cols-2 gap-3">
                  {mode === "count" ? (
                    <Field label={t("planner.heatCountShort")} htmlFor="heat-count">
                      <Input id="heat-count" type="number" inputMode="numeric" min={2} max={Math.max(n, 2)} value={heatCount} className="h-11 text-center text-lg font-bold"
                        onChange={(e) => setHeatCount(Math.max(2, Math.floor(Number(e.target.value)) || 2))} />
                    </Field>
                  ) : (
                    <Field label={t("planner.targetSizeShort")} htmlFor="target-size">
                      <Input id="target-size" type="number" inputMode="numeric" min={2} value={targetSize} className="h-11 text-center text-lg font-bold"
                        onChange={(e) => setTargetSize(Math.max(2, Math.floor(Number(e.target.value)) || 2))} />
                    </Field>
                  )}
                  <Field label={t("planner.advanceHeat")} htmlFor="advance" hint={t("planner.advanceHint")}>
                    <Input id="advance" type="number" inputMode="numeric" min={1} value={advance} className="h-11 text-center text-lg font-bold"
                      onChange={(e) => { setAdvance(Math.max(1, Math.floor(Number(e.target.value)) || 1)); setDirty(true); }} />
                  </Field>
                </div>
              </div>
            ))}
          </div>
        </fieldset>

        <div className="flex min-w-0 flex-col gap-2 lg:min-h-0 lg:flex-1">
          {heatsMode && !readOnly && (
            <fieldset disabled={pending} className="flex min-w-0 shrink-0 flex-wrap items-center gap-2">
              <legend className="sr-only">{t("planner.distribution")}</legend>
              <Select id="order" aria-label={t("planner.distribution")} value={order} className="h-11 !w-auto rounded-full"
                onChange={(e) => { const o = e.target.value as Order; setOrder(o); regenerate({ order: o }); }}>
                <option value="INDEX">{t("planner.byIndex")}</option>
                <option value="SHUFFLE">{t("planner.shuffle")}</option>
              </Select>
              <label className="flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-3 text-sm font-medium shadow-sm">
                <input type="checkbox" checked={spread} onChange={(e) => { setSpread(e.target.checked); regenerate({ spread: e.target.checked }); }} className="size-5 accent-[var(--primary)]" />
                {t("planner.spread")}
              </label>
              <InfoHint>{`${t("planner.spreadHint")} ${t("planner.dragHint")}`}</InfoHint>
              <span className="ml-auto flex flex-wrap gap-2">
                {order === "SHUFFLE" && (
                  <Button type="button" variant="secondary" className="min-h-11 rounded-full px-4" onClick={() => { const s = Math.floor(Math.random() * 1_000_000) + 1; setSeed(s); regenerate({ seed: s }); }}>
                    <Shuffle aria-hidden /> {t("planner.reshuffle")}
                    <span className="nums text-xs text-muted">#{seed}</span>
                  </Button>
                )}
                <Button type="button" variant="secondary" className="min-h-11 rounded-full px-4" onClick={() => regenerate()}>
                  <Wand2 aria-hidden /> {t("planner.generate")}
                </Button>
              </span>
            </fieldset>
          )}
          <DndContext
            sensors={sensors}
            onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))}
            onDragEnd={onDragEnd}
            onDragCancel={() => setActiveId(null)}
          >
            <div className="mac-scroll flex snap-x gap-3 overflow-x-auto pb-1 lg:min-h-0 lg:flex-1">
              {heats.map((ids, i) => (
                <HeatColumn
                  key={i}
                  index={i}
                  members={ids.map((id) => byId.get(id)).filter((p): p is PlannerParticipant => !!p)}
                  disabled={readOnly || pending || format === "SINGLE"}
                  showAdvance={heatsMode}
                  advanceOverride={heatAdvance[i] ?? null}
                  defaultAdvance={advance}
                  onAdvance={(v) => { setHeatAdvance((prev) => { const c = heats.map((_, k) => prev[k] ?? null); c[i] = v; return c; }); setDirty(true); }}
                  single={format === "SINGLE"}
                />
              ))}
            </div>
            <DragOverlay>{activeId && byId.get(activeId) ? <ChipView p={byId.get(activeId)!} className="shadow-lg ring-2 ring-primary" /> : null}</DragOverlay>
          </DndContext>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[20px] border border-border/60 bg-card px-3 py-2 shadow-[var(--shadow-md)]">
        <div className="flex flex-wrap items-center gap-2">
          <p className="px-2 text-sm font-medium" aria-live="polite">
            {t("planner.summary", { participants: n, heats: heats.length, min: Math.min(...sizes, n), max: Math.max(...sizes, 0) })}
            {unbalanced && <span className="ml-2 text-warning">{t("planner.unbalanced")}</span>}
          </p>
          {hasPlan && !readOnly && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={pending || (lock === "seated" && !reason.trim())}
              onClick={() => { if (window.confirm(t("planner.clearConfirm"))) run(() => clearPlan({ competitionId, reason: reason.trim() || undefined }), t("planner.cleared")); }}
            >
              <Trash2 aria-hidden /> {t("planner.clear")}
            </Button>
          )}
          {!scheme && !readOnly ? (
            <span className="px-2 text-sm text-warning">{t("planner.needScheme")}</span>
          ) : (
            dirty && !pending && <span className="px-2 text-sm text-muted">{t("planner.unsaved")}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {props.next}
          <Button type="button" onClick={save} loading={pending} disabled={readOnly || needReason || !scheme || heats.length === 0}
            className="min-h-11 rounded-full bg-gradient-to-br from-[#6d75f6] to-[#4338ca] px-6 text-white shadow-[0_10px_22px_-8px_rgb(67_56_202/0.7)]">
            <Save aria-hidden /> {t("planner.save")}
          </Button>
        </div>
      </div>
    </div>
  );
}
