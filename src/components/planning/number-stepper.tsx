"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";

/** − value +. While typing, the box may be empty or unfinished; a value is applied once it is at least `min`. */
export function NumberStepper({ id, name, value, min, onChange, less, more }: { id: string; name: string; value: number; min: number; onChange: (v: number) => void; less: string; more: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const step = (v: number) => {
    setDraft(null);
    onChange(v);
  };
  return (
    <div className="flex h-11 items-center rounded-full border border-border bg-card shadow-sm">
      <button type="button" aria-label={less} disabled={value <= min} onClick={() => step(value - 1)} className="press flex size-11 items-center justify-center rounded-full text-primary disabled:opacity-30">
        <Minus className="size-4" aria-hidden />
      </button>
      <input
        id={id}
        aria-label={name}
        type="number"
        inputMode="numeric"
        min={min}
        value={draft ?? value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = Number(e.target.value);
          if (Number.isInteger(v) && v >= min) onChange(v);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className="nums w-12 bg-transparent text-center text-lg font-bold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button type="button" aria-label={more} onClick={() => step(value + 1)} className="press flex size-11 items-center justify-center rounded-full text-primary">
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
