"use client";

import { useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export type ComboOption = { value: string; label: string; detail?: string };

type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: ComboOption[];
  placeholder: string;
  /** Short lists sit in a grid; long ones are a list. */
  columns?: 1 | 3;
  /** Small picture in front of the value, and a tint while a filter is applied. */
  icon?: React.ReactNode;
  active?: boolean;
  "aria-label"?: string;
  /** Give both to let people search and add a value that is not listed. */
  search?: string;
  addLabel?: (typed: string) => string;
  /** Shows an always-visible "add new" button that opens a name box. */
  adder?: { open: string; name: string; add: string };
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-required"?: boolean;
};

/** One line of text; if it is too long, it slides along while the pointer is on it. Touch screens wrap it instead. */
function RunName({ text, className }: { text: string; className?: string }) {
  const inner = useRef<HTMLSpanElement>(null);
  const [run, setRun] = useState(0);
  return (
    <span className={cn("min-w-0 flex-1 overflow-hidden whitespace-nowrap pointer-coarse:whitespace-normal", className)}
      onPointerEnter={(e) => {
        const el = inner.current;
        if (e.pointerType === "mouse" && el && !matchMedia("(prefers-reduced-motion: reduce)").matches) setRun(Math.max(0, el.scrollWidth - el.clientWidth));
      }}
      onPointerLeave={() => setRun(0)}>
      <span ref={inner} className={run ? "inline-block" : "block truncate pointer-coarse:whitespace-normal"}
        style={run ? ({ "--run": `-${run}px`, animation: `run-name ${Math.max(2.5, run / 20)}s linear infinite alternate` } as React.CSSProperties) : undefined}>
        {text}
      </span>
    </span>
  );
}

/** A dropdown that looks like the other fields, with optional search and "add new". */
export function Combobox({ id, value, onChange, options, placeholder, columns = 1, icon, active: tinted, search, addLabel, adder, ...aria }: Props) {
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
        <button id={id} type="button" {...aria} title={chosen || undefined}
          className={cn("flex h-11 w-full items-center justify-between gap-2 group rounded-[10px] border border-border bg-card px-3 text-left text-base shadow-sm transition-[border-color,box-shadow] focus-visible:border-primary aria-[invalid=true]:border-danger data-[state=open]:border-primary data-[state=open]:shadow-[0_0_0_3px_var(--color-primary-soft)] [@media(hover:hover)]:hover:border-primary/50", !!icon && "gap-1.5 px-2.5 text-sm", tinted && "border-primary/50 bg-primary-soft font-semibold text-primary")}>
          {icon && <span aria-hidden className={cn("shrink-0 [&>svg]:size-4", tinted ? "text-primary" : "text-muted")}>{icon}</span>}
          <RunName text={chosen || placeholder} className={cn(!chosen && "text-muted/70")} />
          <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-200 group-data-[state=open]:rotate-180 group-data-[state=open]:text-primary" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} collisionPadding={8}
          className={cn("animate-in z-50 rounded-[16px] border border-border/70 bg-card p-2 shadow-[var(--shadow-lg)]", columns === 3 ? "w-[min(23rem,calc(100vw-1rem))]" : "w-[var(--radix-popover-trigger-width)] min-w-64")}>
          {search && (
            <div className="relative mb-1.5">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input aria-label={search} placeholder={search} value={typed} autoComplete="off" maxLength={200}
                className="h-11 w-full rounded-full border border-border bg-background pl-9 pr-3 text-base focus-visible:border-primary"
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
          <div className={cn("max-h-52 overflow-y-auto overscroll-contain [scrollbar-color:color-mix(in_oklab,var(--muted-foreground)_35%,transparent)_transparent] [scrollbar-width:thin]", columns === 3 ? "grid grid-cols-3 gap-1.5 p-0.5" : "space-y-1.5 p-0.5 pr-1")}>
            {shown.map((o, i) => {
              const on = o.value === value;
              return (
                <button key={o.value} type="button" aria-pressed={on} aria-label={o.detail ? `${o.label} (${o.detail})` : undefined} onClick={() => pick(o.value)}
                  className={cn(
                    "press flex min-h-11 w-full items-center gap-2 rounded-[10px] text-sm transition-colors",
                    columns === 3
                      ? cn("min-h-12 flex-col justify-center gap-0 border px-1 font-semibold leading-tight", on ? "border-transparent bg-gradient-to-br from-[#6d75f6] to-[#4338ca] text-white shadow-md" : "border-border/70 bg-card shadow-sm [@media(hover:hover)]:hover:border-primary/60 [@media(hover:hover)]:hover:bg-primary-soft")
                      : cn("border px-3 text-left font-medium", on ? "border-transparent bg-gradient-to-br from-[#6d75f6] to-[#4338ca] font-semibold text-white shadow-md" : cn("border-border/70 bg-card shadow-sm [@media(hover:hover)]:hover:border-primary/60 [@media(hover:hover)]:hover:bg-primary-soft", search && typed && i === active && "border-primary/60 bg-primary-soft")),
                  )}>
                  {columns === 1 ? <RunName text={o.label} className="py-1.5 leading-snug" /> : <span className="max-w-full truncate">{o.label}</span>}
                  {o.detail && <span className={cn("text-[10px] font-medium", on && columns === 3 ? "opacity-85" : "text-muted")}>{o.detail}</span>}
                  {columns === 1 && on && <Check className="size-4 shrink-0" aria-hidden />}
                </button>
              );
            })}
          </div>
          {canAdd && (
            <button type="button" onClick={() => pick(typed.trim())}
              className={cn("press mt-1 flex min-h-12 w-full items-center gap-2 rounded-[12px] border border-dashed border-primary/40 px-3 text-left text-sm font-semibold text-primary", active === shown.length && "bg-primary-soft")}>
              <Plus className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 truncate">{addLabel(typed.trim())}</span>
            </button>
          )}
          {adder && !canAdd && (
            <div className="mt-2 border-t border-border/70 pt-2">
              {adding ? (
                <div className="p-1">
                  <p className="mb-1.5 text-xs font-medium text-muted">{adder.open}</p>
                  <div className="flex gap-1.5">
                    <input autoFocus aria-label={adder.name} placeholder={adder.name} value={name} autoComplete="off" maxLength={200}
                      className="h-11 min-w-0 flex-1 rounded-[10px] border border-border bg-card px-3 text-base shadow-sm focus-visible:border-primary"
                      onChange={(e) => setName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (name.trim()) pick(name.trim()); } }} />
                    <button type="button" disabled={!name.trim()} onClick={() => pick(name.trim())}
                      className="press h-11 rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-fg disabled:opacity-50">
                      {adder.add}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setAdding(true)}
                  className="press flex min-h-11 w-full items-center gap-2 rounded-[10px] px-3 text-left text-sm font-semibold text-primary [@media(hover:hover)]:hover:bg-primary-soft">
                  <Plus className="size-4 shrink-0" aria-hidden />
                  {adder.open}
                </button>
              )}
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
