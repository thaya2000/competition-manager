"use client";

import * as S from "@radix-ui/react-switch";

/** Labelled on/off row: label + hint on the left, switch on the right (44px target). */
export function SwitchRow({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-h-11 items-start justify-between gap-4 py-2">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      </label>
      <S.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        className="press relative mt-0.5 h-7 w-12 shrink-0 rounded-full bg-border outline-offset-2 transition-colors data-[state=checked]:bg-primary"
      >
        <S.Thumb className="block size-6 translate-x-0.5 rounded-full bg-white shadow transition-transform duration-200 data-[state=checked]:translate-x-[22px]" />
      </S.Root>
    </div>
  );
}
