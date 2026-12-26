"use client";

import { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export type ComboOption = { value: string; label: string };

type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: ComboOption[];
  placeholder: string;
  /** Short lists sit in a grid; long ones are a list. */
  columns?: 1 | 3;
  /** Give both to let people search and add a value that is not listed. */
  search?: string;
  addLabel?: (typed: string) => string;
  /** Shows an always-visible "add new" button that opens a name box. */
  adder?: { open: string; name: string; add: string };
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-required"?: boolean;
};

/** A dropdown that looks like the other fields, with optional search and "add new". */
export function Combobox({ id, value, onChange, options, placeholder, columns = 1, search, addLabel, adder, ...aria }: Props) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const term = typed.trim().toLowerCase();
  const shown = options.filter((o) => o.label.toLowerCase().includes(term));
  const canAdd = !!addLabel && !!term && !options.some((o) => o.value.toLowerCase() === term);
  const chosen = options.find((o) => o.value === value)?.label ?? value;
  const count = shown.length + (canAdd ? 1 : 0);

  function pick(next: string) {
    onChange(next);
    setOpen(false);
  }

  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setTyped(""); setActive(0); setAdding(false); setName(""); }}>
      <Popover.Trigger asChild>
        <button id={id} type="button" {...aria}
          className="flex h-11 w-full items-center justify-between gap-2 rounded-[8px] border border-border bg-card px-3 text-left text-base shadow-sm focus-visible:border-primary aria-[invalid=true]:border-danger data-[state=open]:border-primary">
          <span className={cn("min-w-0 truncate", !chosen && "text-muted/70")}>{chosen || placeholder}</span>
          <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} collisionPadding={8}
          className={cn("z-50 rounded-[12px] border border-border bg-card p-1.5 shadow-lg", columns === 3 ? "w-72" : "w-[var(--radix-popover-trigger-width)] min-w-64")}>
          {search && (
            <div className="relative mb-1.5">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input aria-label={search} placeholder={search} value={typed} autoComplete="off" maxLength={200}
                className="h-11 w-full rounded-[8px] border border-border bg-card pl-9 pr-3 text-base focus-visible:border-primary"
                onChange={(e) => { setTyped(e.target.value); setActive(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    if (count) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : count - 1)) % count);
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    if (shown[active]) pick(shown[active].value);
                    else if (canAdd) pick(typed.trim());
                  }
                }} />
            </div>
          )}
          <div className={cn("max-h-64 overflow-y-auto overscroll-contain", columns === 3 && "grid grid-cols-3 gap-1")}>
            {shown.map((o, i) => (
              <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => pick(o.value)}
                className={cn(
                  "press flex min-h-11 w-full items-center justify-between gap-2 rounded-[8px] px-3 text-sm [@media(hover:hover)]:hover:bg-primary-soft",
                  columns === 3 && "justify-center px-1",
                  o.value === value ? "bg-primary-soft font-semibold text-primary" : search && i === active && "bg-primary-soft/60",
                )}>
                <span className="min-w-0 truncate">{o.label}</span>
                {columns === 1 && o.value === value && <Check className="size-4 shrink-0" aria-hidden />}
              </button>
            ))}
          </div>
          {canAdd && (
            <button type="button" onClick={() => pick(typed.trim())}
              className={cn("press flex min-h-11 w-full items-center gap-2 rounded-[8px] px-3 text-left text-sm font-semibold text-primary", active === shown.length && "bg-primary-soft")}>
              <Plus className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 truncate">{addLabel(typed.trim())}</span>
            </button>
          )}
          {adder && !canAdd && (
            <div className="mt-1.5 border-t border-border pt-1.5">
              {adding ? (
                <div className="flex gap-1.5">
                  <input autoFocus aria-label={adder.name} placeholder={adder.name} value={name} autoComplete="off" maxLength={200}
                    className="h-11 min-w-0 flex-1 rounded-[8px] border border-border bg-card px-3 text-base focus-visible:border-primary"
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (name.trim()) pick(name.trim()); } }} />
                  <button type="button" disabled={!name.trim()} onClick={() => pick(name.trim())}
                    className="press h-11 rounded-[8px] bg-primary px-4 text-sm font-semibold text-primary-fg disabled:opacity-50">{adder.add}</button>
                </div>
              ) : (
                <button type="button" onClick={() => setAdding(true)}
                  className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-primary-soft text-sm font-semibold text-primary">
                  <Plus className="size-4" aria-hidden /> {adder.open}
                </button>
              )}
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
