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
import { Check, Flag, Lock, Save, School, Shuffle, Split, Trash2, TriangleAlert, Users, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { distributeHeats } from "@/domain";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { Input, Select } from "@/components/ui/input";
import { clearPlan, savePlan, confirmAdvancement, setAdvanceCounts, dropHeat } from "@/lib/api/planning";
import { heatLabel } from "@/domain";
import { advanceStillOpen, type Format, type PlanLock } from "@/domain/planning";
import type { PlannerParticipant } from "@/lib/api/planning-types";
import { cn } from "@/lib/utils";
import { ChipView, HeatColumn } from "./heat-board";
import { NumberStepper } from "./number-stepper";
import { useParticipantFilter } from "./participant-filter";
import { SingleRoundList } from "./single-round-list";

type Order = "INDEX" | "SHUFFLE";
type Mode = "count" | "size";
const ERROR_KEYS = ["invalid", "finalSeated", "notHeats", "heatsNotLocked", "nobodyAdvances", "twoHeats", "emptyHeat", "notFound", "frozen", "reasonRequired", "participantsChanged", "noScheme"];

export function RoundPlanner(props: {
  competitionId: string;
  participants: PlannerParticipant[];
  threshold: number;
  initialFormat: Format;
  initialAdvance: number;
  initialHeats: string[][];
  initialHeatAdvance: (number | null)[];
  lock: PlanLock;
  finalStatus: string | null;
  savedHeats: { id: string; status: string }[];
  canConfirm: boolean;
  initialScheme: string | null;
  schemes: { id: string; name: string }[];
  next?: React.ReactNode;
  header: (actions: React.ReactNode) => React.ReactNode;
  children?: React.ReactNode;
}) {
  const { competitionId, participants, threshold, lock } = props;
  const t = useTranslations("planning");
  const router = useRouter();
  const [pending, start] = useTransition();
  const n = participants.length;
  const byId = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);
  const readOnly = lock === "frozen";
  // after marking only the "go through" numbers stay open
  const advanceOnly = readOnly && props.initialFormat === "HEATS_FINAL" && advanceStillOpen(props.finalStatus);
  const advanceLocked = (readOnly && !advanceOnly) || pending;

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

  const generate = (f: Format, o: { order?: Order; seed?: number; spread?: boolean; mode?: Mode; heatCount?: number; targetSize?: number } = {}): string[][] => {
    const by = o.mode ?? mode;
    const list = participants.map((p) => ({ id: p.id, indexNumber: p.indexNumber, indexSeq: p.indexSeq, school: p.school }));
    if (f === "SINGLE") return list.length ? [list.map((p) => p.id)] : [];
    return distributeHeats(list, {
      heatCount: by === "count" ? (o.heatCount ?? heatCount) : undefined,
      targetSize: by === "size" ? (o.targetSize ?? targetSize) : undefined,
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

  const filter = useParticipantFilter(participants);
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

  const saveAdvance = () =>
    run(async () => {
      const r = await setAdvanceCounts({ competitionId, advancePerHeat: advance, heatAdvance: heats.map((_, i) => heatAdvance[i] ?? null) });
      // an already created final holds the old list, so rebuild it
      if (r.ok && props.finalStatus === "DRAFT" && props.canConfirm) return confirmAdvancement({ competitionId });
      return r;
    }, t("planner.saved"));

  // competition day: a saved heat that is not being marked can be dropped, while two or more remain
  const openHeat = (h?: { status: string }) => h?.status === "DRAFT" || h?.status === "SEATED";
  const canDrop = (i: number) => !dirty && !pending && props.savedHeats.length > 2 && advanceStillOpen(props.finalStatus)
    && openHeat(props.savedHeats[i]) && props.savedHeats.some((h, k) => k !== i && openHeat(h));
  const drop = (i: number, name: string) => {
    if (!window.confirm(t("planner.dropConfirm", { name }))) return;
    let why = reason.trim();
    if (!why && props.savedHeats.some((h) => h.status === "SEATED")) why = window.prompt(t("planner.reason"))?.trim() ?? "";
    if (!why && props.savedHeats.some((h) => h.status === "SEATED")) return;
    run(() => dropHeat({ competitionId, roundId: props.savedHeats[i].id, reason: why || undefined }), t("planner.dropped", { name }));
  };

  const needReason = lock === "seated" && !reason.trim();

  if (n === 0) return null;

  const heatsMode = format === "HEATS_FINAL";
  const locked = readOnly || pending;
  const size = mode === "count" ? heatCount : targetSize;
  const setSize = (v: number) => {
    const next = Math.min(Math.max(2, Math.floor(v) || 2), Math.max(n, 2));
    if (mode === "count") setHeatCount(next);
    else setTargetSize(next);
    regenerate(mode === "count" ? { heatCount: next } : { targetSize: next });
  };
  const changeAdvance = (v: number) => { setAdvance(Math.max(1, Math.floor(v) || 1)); setDirty(true); };
  const pickFormat = (f: Format) => { setFormat(f); apply(generate(f)); };

  const group = (label: React.ReactNode, children: React.ReactNode, className?: string) => (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className="flex h-6 items-center gap-1 text-xs font-semibold text-muted">{label}</div>
      {children}
    </div>
  );
  const stepper = (id: string, name: string, value: number, min: number, onChange: (v: number) => void) => (
    <NumberStepper key={`${id}-${mode}`} id={id} name={name} value={value} min={min} onChange={onChange} less={t("planner.less", { name })} more={t("planner.more", { name })} />
  );
  const round = "press flex size-11 items-center justify-center rounded-full border border-border bg-card text-primary shadow-sm";

  const actions = (
    <>
      <span className="flex min-h-11 items-center gap-1.5 rounded-full border border-border/60 bg-card px-4 text-sm font-semibold shadow-[var(--shadow-md)]">
        <Users className="size-4 text-primary" aria-hidden />
        {t("planner.size", { count: n })}
      </span>
      {hasPlan && !readOnly && (
        <button type="button" title={t("planner.clear")} aria-label={t("planner.clear")} className={cn(round, "text-danger disabled:opacity-40")}
          disabled={pending || (lock === "seated" && !reason.trim())}
          onClick={() => { if (window.confirm(t("planner.clearConfirm"))) run(() => clearPlan({ competitionId, reason: reason.trim() || undefined }), t("planner.cleared")); }}>
          <Trash2 className="size-4" aria-hidden />
        </button>
      )}
      {props.next}
      <Button type="button" onClick={advanceOnly ? saveAdvance : save} loading={pending} disabled={advanceOnly ? !dirty : readOnly || needReason || !scheme || heats.length === 0}
        className="min-h-11 rounded-full bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] px-6 text-white shadow-[0_10px_22px_-8px_rgb(180_71_15/0.7)]">
        <Save aria-hidden /> {t(heatsMode ? "planner.save" : "planner.saveRound")}
        {dirty && !pending && scheme && <span className="size-2 rounded-full bg-[#fbbf24]" title={t("planner.unsaved")}><span className="sr-only">{t("planner.unsaved")}</span></span>}
      </Button>
    </>
  );

  return (
    <>
      {props.header(actions)}
      <div className="mac-scroll -mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1 pb-2">
        <div className="flex flex-col gap-3 lg:h-full lg:min-h-[22rem] lg:shrink-0">
          {readOnly && (
            <p role="status" className="flex shrink-0 items-center gap-2 rounded-full border border-warning/30 bg-warning-soft px-4 py-2 text-sm">
              <Lock className="size-4 shrink-0 text-warning" aria-hidden />
              {t(advanceOnly ? "planner.frozenAdvance" : "planner.frozen")}
            </p>
          )}
          {lock === "seated" && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-[20px] border border-warning/30 bg-warning-soft px-3 py-2 text-sm">
              <Lock className="size-4 shrink-0 text-warning" aria-hidden />
              <Input id="plan-reason" aria-label={t("planner.reason")} aria-required placeholder={t("planner.reason")} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="h-11 min-w-48 flex-1 bg-card" />
              <InfoHint>{`${t("planner.seatedWarning")} ${t("planner.reasonHint")}`}</InfoHint>
            </div>
          )}

          <fieldset disabled={pending} className="flex min-w-0 shrink-0 flex-wrap items-end gap-x-3 gap-y-3 rounded-[20px] border border-border/60 bg-card px-3 pb-3 pt-2 shadow-[var(--shadow-md)]">
            <legend className="sr-only">{t("planner.settings")}</legend>
            <fieldset disabled={readOnly} className="contents">
            {group(
              <>
                <label htmlFor="plan-scheme">{t("planner.scheme")}</label>
              </>,
              <Select id="plan-scheme" aria-required className="h-11 rounded-full" value={scheme} onChange={(e) => { setScheme(e.target.value); setDirty(true); }} aria-invalid={!scheme}>
                <option value="" disabled>{t("planner.schemePick")}</option>
                {props.schemes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>,
              "w-full sm:w-56",
            )}
            {group(
              <>
                {t("planner.format")}
                <InfoHint>{t("planner.suggestion", { threshold })}</InfoHint>
              </>,
              <div role="radiogroup" aria-label={t("planner.format")} className="flex h-11 gap-1 rounded-full bg-background p-1">
                {(["SINGLE", "HEATS_FINAL"] as const).map((f) => (
                  <button key={f} type="button" role="radio" aria-checked={format === f} disabled={f === "HEATS_FINAL" && n < 2} onClick={() => pickFormat(f)}
                    className={cn("press flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-sm font-semibold disabled:opacity-40", format === f ? "bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-[var(--shadow-md)]" : "text-muted")}>
                    {f === "SINGLE" ? <Flag className="size-4" aria-hidden /> : <Split className="size-4" aria-hidden />}
                    {t(`format.${f}`)}
                  </button>
                ))}
              </div>,
            )}
            </fieldset>
            {heatsMode && (
              <>
                <fieldset disabled={readOnly} className="contents">
                {group(
                  <select aria-label={t("planner.splitBy")} value={mode} className="-ml-1 h-6 rounded-md bg-transparent px-0.5 !text-xs font-semibold text-muted"
                    onChange={(e) => { const m = e.target.value as Mode; setMode(m); regenerate({ mode: m }); }}>
                    <option value="count">{t("planner.byCount")}</option>
                    <option value="size">{t("planner.bySize")}</option>
                  </select>,
                  stepper("heat-size", mode === "count" ? t("planner.byCount") : t("planner.bySize"), size, 2, setSize),
                )}
                </fieldset>
                <fieldset disabled={advanceLocked} className="contents">
                {group(
                  <>
                    {t("planner.advance")}
                    <InfoHint>{t("planner.advanceHint")}</InfoHint>
                  </>,
                  stepper("advance", t("planner.advance"), advance, 1, changeAdvance),
                )}
                </fieldset>
                <fieldset disabled={readOnly} className="contents">
                {group(
                  <>
                    {t("planner.distribution")}
                    <InfoHint>{`${t("planner.spreadHint")} ${t("planner.dragHint")}`}</InfoHint>
                  </>,
                  <div className="flex gap-2">
                    <Select id="order" aria-label={t("planner.distribution")} value={order} className="h-11 !w-auto rounded-full"
                      onChange={(e) => { const o = e.target.value as Order; setOrder(o); regenerate({ order: o }); }}>
                      <option value="INDEX">{t("planner.byIndex")}</option>
                      <option value="SHUFFLE">{t("planner.shuffle")}</option>
                    </Select>
                    <button type="button" aria-pressed={spread} onClick={() => { setSpread(!spread); regenerate({ spread: !spread }); }}
                      className={cn("press flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-semibold shadow-sm", spread ? "border-primary/30 bg-primary-soft text-primary" : "border-border bg-card text-muted")}>
                      {spread ? <Check className="size-4" aria-hidden /> : <School className="size-4" aria-hidden />}
                      {t("planner.mixSchools")}
                    </button>
                    <button type="button" title={order === "SHUFFLE" ? t("planner.reshuffle") : t("planner.generate")} aria-label={order === "SHUFFLE" ? t("planner.reshuffle") : t("planner.generate")} className={round}
                      onClick={() => { if (order !== "SHUFFLE") return regenerate(); const v = Math.floor(Math.random() * 1_000_000) + 1; setSeed(v); regenerate({ seed: v }); }}>
                      {order === "SHUFFLE" ? <Shuffle className="size-4" aria-hidden /> : <Wand2 className="size-4" aria-hidden />}
                    </button>
                  </div>,
                )}
                </fieldset>
              </>
            )}
            {((!scheme && !readOnly) || unbalanced) && (
              <div role="status" className="ml-auto flex min-h-11 flex-wrap items-center gap-2 rounded-full border border-warning/30 bg-warning-soft py-1 pl-3 pr-1.5 text-sm font-medium">
                <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden />
                <span className="pr-1.5">{[!scheme && !readOnly ? t("planner.needScheme") : null, unbalanced ? t("planner.unbalanced") : null].filter(Boolean).join(" · ")}</span>
                {!scheme && props.schemes.length === 0 && (
                  <Link href="/setup/schemes" className="press flex min-h-9 items-center rounded-full bg-card px-3 font-semibold text-primary shadow-sm pointer-coarse:min-h-11">{t("planner.createScheme")}</Link>
                )}
              </div>
            )}
          </fieldset>

          {!heatsMode ? (
            <SingleRoundList members={participants} />
          ) : (
          <>
          <search aria-label={t("planner.find")} className="flex shrink-0 flex-col gap-2 rounded-[20px] border border-border/60 bg-card p-2 shadow-[var(--shadow-md)] md:flex-row md:items-center">
            {filter.controls}
          </search>
          <DndContext
            sensors={sensors}
            onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))}
            onDragEnd={onDragEnd}
            onDragCancel={() => setActiveId(null)}
          >
            <div className="mac-scroll relative flex min-w-0 snap-x gap-3 overflow-x-auto pb-1 lg:min-h-0 lg:flex-1">
              {heats.map((ids, i) => (
                <HeatColumn
                  key={i}
                  index={i}
                  members={ids.map((id) => byId.get(id)).filter((p): p is PlannerParticipant => !!p)}
                  match={filter.active ? filter.match : undefined}
                  disabled={locked}
                  advanceLocked={advanceLocked}
                  onDrop={canDrop(i) ? () => drop(i, t("advancement.heatName", { letter: heatLabel(i) })) : undefined}
                  showAdvance={heatsMode}
                  advanceOverride={heatAdvance[i] ?? null}
                  defaultAdvance={advance}
                  onAdvance={(v) => { setHeatAdvance((prev) => { const c = heats.map((_, k) => prev[k] ?? null); c[i] = v; return c; }); setDirty(true); }}
                />
              ))}
            </div>
            <DragOverlay>{activeId && byId.get(activeId) ? <ChipView p={byId.get(activeId)!} className="shadow-lg ring-2 ring-primary" /> : null}</DragOverlay>
          </DndContext>
          </>
          )}
        </div>
        {props.children}
      </div>
    </>
  );
}
