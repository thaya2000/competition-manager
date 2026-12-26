"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import { Users, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { heatLabel } from "@/domain";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PlannerParticipant } from "@/lib/api/planning-types";

export const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Stable, non-semantic colour per school (no pinks or reds); always paired with text so colour is never the only signal. */
const SCHOOL_COLOURS = ["#c2571a", "#c4850c", "#6f861c", "#2a8f4c", "#0f8a7e", "#0f625a", "#b23a2a", "#8a5a3c", "#9a6310", "#6b625a"];

export function hue(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 9973;
  return SCHOOL_COLOURS[h % SCHOOL_COLOURS.length];
}

const firstLetter = (word: string) => [...new Intl.Segmenter().segment(word)][0]?.segment ?? "";

/** The person's initials in a circle of their school's colour. */
export function SchoolAvatar({ name, school }: { name: string; school: string }) {
  const words = name.trim().split(/\s+/);
  const colour = hue(norm(school));
  return (
    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold uppercase text-white shadow-sm ring-2 ring-white"
      style={{ background: `linear-gradient(150deg, color-mix(in srgb, ${colour} 70%, white), ${colour})` }}>
      {firstLetter(words[0])}{words.length > 1 ? firstLetter(words[words.length - 1]) : ""}
    </span>
  );
}

export function schoolMix(members: readonly PlannerParticipant[]) {
  const m = new Map<string, number>();
  for (const p of members) m.set(norm(p.school), (m.get(norm(p.school)) ?? 0) + 1);
  const parts = [...m.entries()].sort((a, b) => b[1] - a[1]);
  return { schools: m.size, top: parts[0]?.[1] ?? 0, parts };
}

export function ChipView({ p, className }: { p: PlannerParticipant; className?: string }) {
  return (
    <div className={cn("flex min-h-16 shrink-0 items-center gap-3 rounded-[16px] border border-border/70 bg-card px-3 py-2 text-sm shadow-sm transition-[border-color,box-shadow] [@media(hover:hover)]:hover:border-primary/40 [@media(hover:hover)]:hover:shadow-[var(--shadow-md)]", className)}>
      <SchoolAvatar name={p.name} school={p.school} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold leading-snug" title={p.name}>{p.name}</span>
        <span className="block truncate text-xs leading-snug text-muted" title={p.school}>{p.school}</span>
        <span className="nums block text-[11px] leading-snug text-muted">{p.indexNumber}</span>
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
  match,
  disabled,
  advanceLocked,
  onDrop,
  showAdvance,
  advanceOverride,
  defaultAdvance,
  onAdvance,
}: {
  index: number;
  members: PlannerParticipant[];
  match?: (p: PlannerParticipant) => boolean;
  disabled: boolean;
  showAdvance: boolean;
  advanceOverride: number | null;
  advanceLocked: boolean;
  onDrop?: () => void;
  defaultAdvance: number;
  onAdvance: (v: number | null) => void;
}) {
  const t = useTranslations("planning");
  const { setNodeRef, isOver } = useDroppable({ id: `heat-${index}`, disabled });
  const letter = heatLabel(index);
  const title = t("planner.heatName", { letter });
  const inputId = `adv-${index}`;
  const shown = match ? members.filter(match) : members;
  return (
    <section
      aria-label={title}
      className={cn(
        "relative flex w-[272px] shrink-0 snap-start flex-col overflow-hidden rounded-[20px] border bg-card shadow-[var(--shadow-md)] sm:w-auto sm:min-w-[17rem] sm:flex-1 lg:min-h-0",
        isOver ? "border-primary ring-2 ring-primary/30" : "border-border",
      )}
    >
      <header className="flex min-h-14 shrink-0 items-center gap-1.5 bg-gradient-to-b from-[#d0611c] to-[#b4470f] px-3 py-1.5 text-white">
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white font-bold text-[#b4470f]">{letter}</span>
        <h3 className="shrink-0 whitespace-nowrap text-base font-semibold">{title}</h3>
        <span className="nums flex shrink-0 items-center gap-1 rounded-full bg-white/20 px-2 py-1 text-sm font-bold">
          <Users className="size-3.5" aria-hidden />
          <span aria-hidden>{match ? `${shown.length}/${members.length}` : members.length}</span>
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
              disabled={advanceLocked}
              placeholder={String(defaultAdvance)}
              value={advanceOverride ?? ""}
              onChange={(e) => onAdvance(e.target.value === "" ? null : Math.max(1, Math.floor(Number(e.target.value)) || 1))}
              className="h-9 !w-12 !px-1 text-center text-sm font-bold text-foreground pointer-coarse:h-11"
            />
          </label>
        )}
      </header>
      <div ref={setNodeRef} className={cn("mac-scroll min-h-24 max-h-[26rem] gap-2 overflow-y-auto p-2.5 lg:max-h-none lg:flex-1", "grid content-start grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]")}>
        {shown.map((p) => (
          <Chip key={p.id} p={p} disabled={disabled} />
        ))}
        {members.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted">{t("planner.dropHere")}</p>}
        {members.length > 0 && shown.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted">{t("planner.noMatch")}</p>}
      </div>
      {onDrop && (
        <button type="button" onClick={onDrop}
          className="press flex min-h-11 shrink-0 items-center justify-center gap-1.5 border-t border-border/60 text-sm font-semibold text-muted [@media(hover:hover)]:hover:bg-danger/5 [@media(hover:hover)]:hover:text-danger">
          <Trash2 className="size-4" aria-hidden />
          {t("planner.dropHeat")}
        </button>
      )}
    </section>
  );
}
