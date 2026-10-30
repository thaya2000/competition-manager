"use client";

import * as React from "react";
import * as C from "@radix-ui/react-checkbox";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * USAGE: <Checkbox checked={v} onCheckedChange={(c) => ...} aria-label="..." /> or wrap with <CheckboxField label="..."/>.
 * The visual box is 20px but the hit area is 44px (padding via the wrapper).
 */
export const Checkbox = React.forwardRef<HTMLButtonElement, React.ComponentProps<typeof C.Root>>(
  ({ className, ...p }, ref) => (
    <C.Root
      ref={ref}
      className={cn(
        "press group relative flex size-5 shrink-0 items-center justify-center rounded-[6px] border border-border bg-card shadow-sm transition-colors data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary disabled:opacity-50",
        "before:absolute before:-inset-3 before:content-['']",
        className,
      )}
      {...p}
    >
      <C.Indicator className="text-primary-fg">
        {p.checked === "indeterminate" ? <Minus className="size-3.5" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
      </C.Indicator>
    </C.Root>
  ),
);
Checkbox.displayName = "Checkbox";

export function CheckboxField({ label, hint, id, ...p }: React.ComponentProps<typeof C.Root> & { label: React.ReactNode; hint?: React.ReactNode }) {
  const uid = React.useId();
  const cid = id ?? uid;
  return (
    <div className="flex min-h-11 items-start gap-3 py-2.5">
      <Checkbox id={cid} className="mt-0.5" {...p} />
      <label htmlFor={cid} className="min-w-0 flex-1 cursor-pointer text-sm">
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </label>
    </div>
  );
}
