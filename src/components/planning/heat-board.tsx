"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useTranslations } from "next-intl";
import { heatLabel } from "@/domain";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PlannerParticipant } from "@/server/queries/planning";

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Stable, non-semantic hue per school; always paired with text so colour is never the only signal. */
function hue(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360;
  return `hsl(${h} 55% 50%)`;
}

export function schoolMix(members: readonly PlannerParticipant[]) {
  const m = new Map<string, number>();
  for (const p of members) m.set(norm(p.school), (m.get(norm(p.school)) ?? 0) + 1);
  const parts = [...m.entries()].sort((a, b) => b[1] - a[1]);
  return { schools: m.size, top: parts[0]?.[1] ?? 0, parts };
}

export function ChipView({ p, className }: { p: PlannerParticipant; className?: string }) {
  return (
    <div className={cn("flex min-h-11 items-center gap-2.5 rounded-[8px] border border-border bg-card px-3 py-1.5 text-sm shadow-sm", className)}>
      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: hue(norm(p.school)) }} />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium leading-tight">{p.name}</span>
        <span className="block break-words text-xs leading-tight text-muted">
          <span className="nums">{p.indexNumber}</span> · {p.school}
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
  single,
}: {
  index: number;
  members: PlannerParticipant[];
  disabled: boolean;
  showAdvance: boolean;
  advanceOverride: number | null;
  defaultAdvance: number;
  onAdvance: (v: number | null) => void;
  single: boolean;
}) {
  const t = useTranslations("planning");
  const { setNodeRef, isOver } = useDroppable({ id: `heat-${index}`, disabled });
  const mix = schoolMix(members);
  const letter = heatLabel(index);
  const title = single ? t("planner.allParticipants") : t("planner.heatName", { letter });
  const inputId = `adv-${index}`;
  return (
    <section
      aria-label={title}
      className={cn(
        "flex w-[272px] shrink-0 snap-start flex-col rounded-[12px] border bg-background/60 sm:w-[288px]",
        single && "w-full max-w-xl sm:w-full",
        isOver ? "border-primary ring-2 ring-primary/30" : "border-border",
      )}
    >
      <header className="space-y-2 border-b border-border px-3 py-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">{title}</h3>
          <span className="nums text-sm font-medium text-muted">{t("planner.size", { count: members.length })}</span>
        </div>
        <div className="flex h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
          {mix.parts.map(([key, n]) => (
            <span key={key} style={{ width: `${(n / Math.max(members.length, 1)) * 100}%`, background: hue(key) }} />
          ))}
        </div>
        <p className="text-xs text-muted">{t("planner.mix", { schools: mix.schools, top: mix.top })}</p>
        {showAdvance && (
          <div className="flex items-center gap-2">
            <label htmlFor={inputId} className="text-xs text-muted">{t("planner.advanceHeat")}</label>
            <Input
              id={inputId}
              type="number"
              inputMode="numeric"
              min={1}
              disabled={disabled}
              placeholder={String(defaultAdvance)}
              value={advanceOverride ?? ""}
              onChange={(e) => onAdvance(e.target.value === "" ? null : Math.max(1, Math.floor(Number(e.target.value)) || 1))}
              className="h-11 w-20 text-center"
            />
          </div>
        )}
      </header>
      <div ref={setNodeRef} className="flex max-h-[26rem] min-h-24 flex-col gap-2 overflow-y-auto p-2.5">
        {members.map((p) => (
          <Chip key={p.id} p={p} disabled={disabled} />
        ))}
        {members.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted">{t("planner.dropHere")}</p>}
      </div>
    </section>
  );
}
