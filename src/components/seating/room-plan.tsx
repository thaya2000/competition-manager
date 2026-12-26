"use client";

import { AlertTriangle, DoorOpen } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { SeatingRound, SeatingRoom } from "@/lib/api/planning-types";

/** Who is in which room, and when. Read only: changes are made in the list. */
export function RoomPlan({ rounds, rooms, tz, titleOf, clashes }: {
  rounds: SeatingRound[]; rooms: SeatingRoom[]; tz: string; titleOf: (r: SeatingRound) => string; clashes: ReadonlySet<string>;
}) {
  const t = useTranslations("seating");
  const fmt = useFormatter();
  const at = (r: SeatingRound) => (r.scheduledAt ? Date.parse(r.scheduledAt) : Number.MAX_SAFE_INTEGER);
  const booked = rooms.map((room) => ({ room, list: rounds.filter((r) => r.roomId === room.id).sort((a, b) => at(a) - at(b)) }));
  const free = booked.filter((b) => b.list.length === 0);

  return (
    <div className="space-y-3">
      <ul className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {booked.filter((b) => b.list.length > 0).map(({ room, list }) => (
          <li key={room.id} className="overflow-hidden rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)]">
            <h2 className="flex items-center gap-2 bg-gradient-to-b from-[#d0611c] to-[#b4470f] px-3 py-2.5 text-white">
              <DoorOpen className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate font-semibold">{room.name}</span>
              <span className="nums rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold">{t("holds", { capacity: room.capacity })}</span>
            </h2>
            <ul className="divide-y divide-border">
              {list.map((r) => (
                <li key={r.id} className={cn("px-3 py-2.5", clashes.has(r.id) && "bg-danger-soft")}>
                  <p className="nums flex items-center gap-1.5 text-xs font-semibold text-primary">
                    {clashes.has(r.id) && <AlertTriangle className="size-3.5 text-danger" aria-label={t("filter.conflicts")} />}
                    {r.scheduledAt ? fmt.dateTime(new Date(r.scheduledAt), { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : t("noTime")}
                  </p>
                  <p className="truncate text-sm font-semibold" title={titleOf(r)}>{titleOf(r)}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
                      <span className={cn("block h-full rounded-full", r.seats > room.capacity ? "bg-danger" : "bg-primary")} style={{ width: `${Math.min(100, (r.seats / Math.max(room.capacity, 1)) * 100)}%` }} />
                    </span>
                    <span className="nums text-xs text-muted">{r.seats}/{room.capacity}</span>
                  </div>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {free.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {t("freeRooms")}
          {free.map(({ room }) => <span key={room.id} className="rounded-full border border-dashed border-border bg-card px-3 py-1">{room.name} · {room.capacity}</span>)}
        </p>
      )}
    </div>
  );
}
