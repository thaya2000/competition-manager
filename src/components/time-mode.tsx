"use client";

import { User, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Until someone picks, a few minutes means each child in turn and a longer time means everyone together. */
export const guessPerChild = (minutes: string) => minutes === "" || Number(minutes) <= 10;

/** Is an event's time counted for each child, or once for the whole round? */
export function TimeMode({ perChild, label, onPick }: { perChild: boolean; label: string; onPick: (perChild: boolean) => void }) {
  const t = useTranslations("timetable.times");
  return (
    <div role="group" aria-label={label} className="flex grow rounded-full bg-background p-0.5 sm:grow-0">
      {[true, false].map((mode) => (
        <button key={String(mode)} type="button" aria-pressed={perChild === mode} onClick={() => onPick(mode)}
          className={cn("press flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold whitespace-nowrap sm:flex-none",
            perChild === mode ? "bg-card text-primary shadow-sm" : "text-muted")}>
          {mode ? <User className="size-3.5" aria-hidden /> : <Users className="size-3.5" aria-hidden />}{t(mode ? "perChild" : "whole")}
        </button>
      ))}
    </div>
  );
}
