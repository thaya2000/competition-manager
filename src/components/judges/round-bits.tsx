import { Clock, DoorOpen } from "lucide-react";

/** Age group (filled) and round (outlined), shown as two tags. */
export function RoundTags({ category, round }: { category: string; round: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1 overflow-hidden text-[11px] font-semibold leading-4">
      <span className="truncate rounded-full bg-primary-soft px-2 text-primary">{category}</span>
      <span className="shrink-0 rounded-full border border-border px-2 text-muted">{round}</span>
    </span>
  );
}

export function TimeAndRoom({ time, room }: { time: string | null; room: string | null | undefined }) {
  return (
    <span className="nums flex min-w-0 flex-col text-xs">
      {time && <span className="flex items-center gap-1.5 truncate font-semibold"><Clock className="size-3.5 shrink-0 text-primary" aria-hidden />{time}</span>}
      {room && <span className="flex items-center gap-1.5 truncate text-muted"><DoorOpen className="size-3.5 shrink-0" aria-hidden />{room}</span>}
    </span>
  );
}
