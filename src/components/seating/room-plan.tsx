"use client";

import { AlertTriangle, DoorOpen, Users } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { assignLanes } from "@/domain/seating";
import { utcToZonedInput } from "@/lib/judge/window";
import { localized } from "@/lib/i18n/localized";
import { cn } from "@/lib/utils";
import type { SeatingRound, SeatingRoom } from "@/lib/api/planning-types";

// one warm colour per age group, in the order the groups appear
const COLOURS = ["#c2571a", "#0f8a7e", "#6f861c", "#b23a2a", "#c4850c", "#2a8f4c", "#8a5a3c", "#0f625a", "#9a6310", "#6b625a"];
const HOUR_PX = 168;
const LANE_PX = 54;

type Slot = { round: SeatingRound; day: string; start: number; end: number };

/** One day, one row per room, each round drawn where it sits in time. Choosing a block opens it in the list. */
export function RoomPlan({ rounds, rooms, tz, titleOf, clashes, onOpen }: {
  rounds: SeatingRound[]; rooms: SeatingRoom[]; tz: string; titleOf: (r: SeatingRound) => string; clashes: ReadonlySet<string>; onOpen: (r: SeatingRound) => void;
}) {
  const t = useTranslations("seating");
  const fmt = useFormatter();
  const locale = useLocale();
  const [picked, setPicked] = useState("");

  const slots: Slot[] = rounds.flatMap((round) => {
    if (!round.scheduledAt || !rooms.some((r) => r.id === round.roomId)) return [];
    const local = utcToZonedInput(new Date(round.scheduledAt), tz);
    const start = Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
    return [{ round, day: local.slice(0, 10), start, end: start + Math.max(round.durationMinutes, 5) }];
  });
  const placed = new Set(slots.map((s) => s.round.id));
  const waiting = rounds.filter((r) => !placed.has(r.id));
  const days = [...new Set(slots.map((s) => s.day))].sort();
  const day = days.includes(picked) ? picked : days[0];
  const today = slots.filter((s) => s.day === day);

  const from = Math.floor(Math.min(...today.map((s) => s.start), 9 * 60) / 60);
  const to = Math.min(24, Math.max(Math.ceil(Math.max(...today.map((s) => s.end), 0) / 60), from + 5));
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const pct = (minutes: number) => ((minutes - from * 60) / ((to - from) * 60)) * 100;
  const clock = (minutes: number) => fmt.dateTime(new Date(Date.UTC(2000, 0, 1, 0, minutes)), { timeZone: "UTC", hour: "numeric", minute: "2-digit" });

  const groups = [...new Set(rounds.map((r) => localized(locale, r.category.name, r.category.nameTa)))];
  const colourOf = (r: SeatingRound) => COLOURS[groups.indexOf(localized(locale, r.category.name, r.category.nameTa)) % COLOURS.length];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label={t("day")} className="flex flex-wrap gap-2">
          {days.map((d) => (
            <button key={d} type="button" role="radio" aria-checked={d === day} onClick={() => setPicked(d)}
              className={cn("press min-h-11 rounded-full border px-4 text-sm font-bold shadow-sm", d === day ? "border-transparent bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white" : "border-border bg-card text-muted")}>
              {fmt.dateTime(new Date(`${d}T00:00:00Z`), { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })}
            </button>
          ))}
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-muted">
          {groups.map((g, i) => (
            <li key={g} className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-full" style={{ background: COLOURS[i % COLOURS.length] }} />{g}</li>
          ))}
        </ul>
      </div>

      {day && (
        <div className="mac-scroll relative overflow-x-auto rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)]">
          <div style={{ minWidth: `calc(9rem + ${hours.length * HOUR_PX}px)` }}>
            <div aria-hidden className="flex border-b border-border bg-primary-soft/60">
              <div className="sticky left-0 z-20 w-36 shrink-0 bg-primary-soft" />
              <div className="flex flex-1">
                {hours.map((h) => <div key={h} className="nums flex-1 border-l border-border/60 px-2 py-2 text-xs font-bold text-primary">{clock(h * 60)}</div>)}
              </div>
            </div>
            <ul className="divide-y divide-border">
              {rooms.map((room) => {
                const here = today.filter((s) => s.round.roomId === room.id);
                const lanes = assignLanes(here.map((s) => ({ id: s.round.id, start: s.start, end: s.end })));
                const rows = Math.max(1, ...[...lanes.values()].map((l) => l + 1));
                return (
                  <li key={room.id} className="flex">
                    <div className="sticky left-0 z-10 flex w-36 shrink-0 items-center gap-2 border-r border-border bg-card px-3">
                      <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", here.length ? "bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-sm" : "bg-background text-muted")}>
                        <DoorOpen className="size-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold">{room.name}</span>
                        <span className="nums block text-[11px] text-muted">{here.length ? t("holds", { capacity: room.capacity }) : t("free")}</span>
                      </span>
                    </div>
                    <div className="relative flex-1" style={{ height: rows * LANE_PX }}>
                      <div aria-hidden className="absolute inset-0 flex">
                        {hours.map((h) => <div key={h} className="flex-1 border-l border-border/50 first:border-l-0" />)}
                      </div>
                      {here.map(({ round, start, end }) => {
                        const clash = clashes.has(round.id);
                        const colour = colourOf(round);
                        const title = `${titleOf(round)}, ${clock(start)} – ${clock(end)}, ${room.name}`;
                        return (
                          <button key={round.id} type="button" onClick={() => onOpen(round)} title={title} aria-label={`${title}. ${t("round.seats", { count: round.seats })}${clash ? `. ${t("filter.conflicts")}` : ""}`}
                            className={cn("press absolute flex flex-col justify-center overflow-hidden rounded-[12px] border px-2.5 text-left shadow-sm [@media(hover:hover)]:hover:shadow-[var(--shadow-md)]", clash && "border-danger ring-1 ring-danger")}
                            style={{
                              left: `calc(${pct(start)}% + 3px)`, width: `calc(${pct(end) - pct(start)}% - 6px)`,
                              top: (lanes.get(round.id) ?? 0) * LANE_PX + 3, height: LANE_PX - 6,
                              background: `color-mix(in srgb, ${colour} 13%, var(--card))`, borderColor: clash ? undefined : `color-mix(in srgb, ${colour} 35%, transparent)`,
                            }}>
                            <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: colour }} />
                            <span className="flex items-center gap-1 pl-1.5 text-[13px] font-bold leading-tight">
                              {clash && <AlertTriangle className="size-3.5 shrink-0 text-danger" aria-hidden />}
                              <span className="truncate">{localized(locale, round.competition.name, round.competition.nameTa)}{round.stage === "SINGLE" ? "" : ` · ${round.label}`}</span>
                            </span>
                            <span className="flex items-center justify-between gap-2 pl-1.5 text-[11px] text-muted">
                              <span className="truncate">{localized(locale, round.category.name, round.category.nameTa)}</span>
                              <span className={cn("nums flex shrink-0 items-center gap-0.5 font-semibold", round.seats > room.capacity && "text-danger")}><Users className="size-3" aria-hidden />{round.seats}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {waiting.length > 0 && (
        <section className="rounded-[20px] border border-warning/40 bg-warning-soft p-3">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-bold"><AlertTriangle className="size-4 text-warning" aria-hidden />{t("notPlaced", { count: waiting.length })}</h2>
          <ul className="flex flex-wrap gap-2">
            {waiting.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onOpen(r)} className="press flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-3 text-sm font-semibold shadow-sm">
                  <span aria-hidden className="size-2.5 rounded-full" style={{ background: colourOf(r) }} />{titleOf(r)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
