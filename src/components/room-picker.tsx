"use client";

import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

type Option = { id: string; name: string; capacity: number };

/** The rooms an event may use. Nothing picked means any room. */
export function RoomPicker({ rooms, value, label, onChange }: { rooms: Option[]; value: string[]; label: string; onChange: (ids: string[]) => void }) {
  const t = useTranslations("common");
  const picked = value.filter((id) => rooms.some((r) => r.id === id));
  const chip = (on: boolean) => cn("press inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold",
    on ? "border-primary bg-primary-soft text-primary" : "border-border bg-card");
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      <button type="button" aria-pressed={!picked.length} className={chip(!picked.length)} onClick={() => onChange([])}>
        {!picked.length && <Check className="size-4" aria-hidden />}{t("anyRoom")}
      </button>
      {rooms.map((r) => {
        const on = picked.includes(r.id);
        return (
          <button key={r.id} type="button" aria-pressed={on} className={chip(on)} onClick={() => onChange(on ? picked.filter((id) => id !== r.id) : [...picked, r.id])}>
            {on && <Check className="size-4" aria-hidden />}{r.name}<span className="nums text-xs font-medium text-muted">{r.capacity}</span>
          </button>
        );
      })}
    </div>
  );
}
