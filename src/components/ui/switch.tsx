"use client";

import * as React from "react";
import * as S from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

/**
 * USAGE: <Switch checked={v} onCheckedChange={setV} aria-label="..." /> or <SwitchField label="..." hint="..." checked onCheckedChange />.
 * Track is 28px tall with a 44px hit area.
 */
export const Switch = React.forwardRef<HTMLButtonElement, React.ComponentProps<typeof S.Root>>(
  ({ className, ...p }, ref) => (
    <S.Root
      ref={ref}
      className={cn(
        "press relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-transparent bg-border transition-colors data-[state=checked]:bg-primary disabled:opacity-50",
        "before:absolute before:-inset-2 before:content-['']",
        className,
      )}
      {...p}
    >
      <S.Thumb className="block size-6 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform duration-200 [transition-timing-function:var(--ease-out)] data-[state=checked]:translate-x-[22px]" />
    </S.Root>
  ),
);
Switch.displayName = "Switch";

export function SwitchField({ label, hint, id, ...p }: React.ComponentProps<typeof S.Root> & { label: React.ReactNode; hint?: React.ReactNode }) {
  const uid = React.useId();
  const sid = id ?? uid;
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
      <label htmlFor={sid} className="min-w-0 flex-1 cursor-pointer text-sm">
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </label>
      <Switch id={sid} {...p} />
    </div>
  );
}
