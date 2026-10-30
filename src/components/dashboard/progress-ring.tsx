import { cn } from "@/lib/utils";

export type RingTone = "primary" | "success" | "muted";

const STROKE: Record<RingTone, string> = {
  primary: "stroke-primary",
  success: "stroke-success",
  muted: "stroke-border",
};

/** Circular progress; the arc eases to its new length when the value changes. */
export function ProgressRing({ pct, tone = "primary", size = 64, className }: { pct: number; tone?: RingTone; size?: number; className?: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 64 64" className="size-full -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-border/70" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamped / 100)}
          className={cn("transition-[stroke-dashoffset] duration-700 ease-[var(--ease-out)]", STROKE[tone])}
        />
      </svg>
      <span className="nums absolute inset-0 flex items-center justify-center text-[0.8125rem] font-semibold">{Math.round(clamped)}%</span>
    </div>
  );
}
