"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import { Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { heatLabel } from "@/domain";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PlannerParticipant } from "@/lib/api/planning-types";

export const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Stable, non-semantic colour per school (no pinks or reds); always paired with text so colour is never the only signal. */
const SCHOOL_COLOURS = ["#b4470f", "#0d9488", "#16a34a", "#65a30d", "#ca8a04", "#ea580c", "#57534e", "#78350f", "#115e59", "#3f6212"];

export function hue(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 9973;
  return SCHOOL_COLOURS[h % SCHOOL_COLOURS.length];
}

export function schoolMix(members: readonly PlannerParticipant[]) {
  const m = new Map<string, number>();
  for (const p of members) m.set(norm(p.school), (m.get(norm(p.school)) ?? 0) + 1);
  const parts = [...m.entries()].sort((a, b) => b[1] - a[1]);
  return { schools: m.size, top: parts[0]?.[1] ?? 0, parts };
}

export function ChipView({ p, className }: { p: PlannerParticipant; className?: string }) {
  return (
    <div className={cn("flex min-h-11 shrink-0 items-center gap-2.5 rounded-[12px] border border-border bg-card px-3 py-1.5 text-sm shadow-sm", className)}>
      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: hue(norm(p.school)) }} />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium leading-tight">{p.name}</span>
        <span className="block truncate text-xs leading-tight text-muted" title={p.school}>
          <span className="nums">{p.indexNumber}</span>, {p.school}
        </span>
      </span>
    </div>
  );
}

function Chip({ p, disabled }: { p: PlannerParticipant; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: p.id, disabled });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cn("touch-manipulation", !disabled && "cursor-grab active:cursor-grabbing", isDragging && "opacity-30")}>
      <ChipView p={p} />
    </div>
  );
}

export function HeatColumn({
  index,
  members,
  disabled,
  showAdvance,
  advanceOverride,
  defaultAdvance,
  onAdvance,
}: {
  index: number;
  members: PlannerParticipant[];
  disabled: boolean;
  showAdvance: boolean;
  advanceOverride: number | null;
  defaultAdvance: number;
  onAdvance: (v: number | null) => void;
}) {
  const t = useTranslations("planning");
  const { setNodeRef, isOver } = useDroppable({ id: `heat-${index}`, disabled });
  const mix = schoolMix(members);
  const letter = heatLabel(index);
  const title = t("planner.heatName", { letter });
  const inputId = `adv-${index}`;
  return (
    <section
      aria-label={title}
      className={cn(
        "relative flex w-[272px] shrink-0 snap-start flex-col overflow-hidden rounded-[20px] border bg-card shadow-[var(--shadow-md)] sm:w-auto sm:min-w-[17rem] sm:flex-1 lg:min-h-0",
        isOver ? "border-primary ring-2 ring-primary/30" : "border-border",
      )}
    >
      <header className="flex min-h-14 shrink-0 items-center gap-2 bg-gradient-to-b from-[#d0611c] to-[#b4470f] px-3 py-1.5 text-white">
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white font-bold text-[#b4470f]">{letter}</span>
        <h3 className="shrink-0 whitespace-nowrap text-base font-semibold">{title}</h3>
        <span className="nums flex shrink-0 items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-sm font-bold">
          <Users className="size-3.5" aria-hidden />
          <span aria-hidden>{members.length}</span>
          <span className="sr-only">{t("planner.size", { count: members.length })}</span>
        </span>
        <span className="flex-1" />
        {showAdvance && (
          <label className="flex shrink-0 items-center gap-1.5 text-xs font-semibold" htmlFor={inputId}>
            <span aria-hidden title={t("planner.advanceHeat")}>{t("planner.top")}</span>
            <span className="sr-only">{t("planner.advanceHeat")}</span>
            <Input
              id={inputId}
              type="number"
              inputMode="numeric"
              min={1}
              disabled={disabled}
              placeholder={String(defaultAdvance)}
              value={advanceOverride ?? ""}
              onChange={(e) => onAdvance(e.target.value === "" ? null : Math.max(1, Math.floor(Number(e.target.value)) || 1))}
              className="h-9 !w-14 text-center text-sm font-bold text-foreground pointer-coarse:h-11"
            />
          </label>
        )}
      </header>
      {/* one coloured slice per school; the counts are in the tooltip */}
      <div role="img" aria-label={t("planner.mix", { schools: mix.schools, top: mix.top })} title={t("planner.mix", { schools: mix.schools, top: mix.top })} className="flex h-1.5 shrink-0 overflow-hidden bg-border">
        {mix.parts.map(([key, n]) => (
          <span key={key} style={{ width: `${(n / Math.max(members.length, 1)) * 100}%`, background: hue(key) }} />
        ))}
      </div>
      <div ref={setNodeRef} className={cn("mac-scroll min-h-24 max-h-[26rem] gap-2 overflow-y-auto p-2.5 lg:max-h-none lg:flex-1", "grid content-start grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]")}>
        {members.map((p) => (
          <Chip key={p.id} p={p} disabled={disabled} />
        ))}
        {members.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted">{t("planner.dropHere")}</p>}
      </div>
    </section>
  );
}
