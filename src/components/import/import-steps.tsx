import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type StepKey = "upload" | "map" | "review" | "confirm" | "report";
export const STEP_ORDER: StepKey[] = ["upload", "map", "review", "confirm", "report"];

/** Local step indicator (swap for the shared Stepper once it exists). */
export function ImportSteps({ current, labels }: { current: StepKey; labels: Record<StepKey, string> }) {
  const at = STEP_ORDER.indexOf(current);
  return (
    <ol className="mb-6 flex items-center gap-2 overflow-x-auto pb-1" aria-label="Progress">
      {STEP_ORDER.map((k, i) => {
        const done = i < at;
        const active = i === at;
        return (
          <li key={k} className="flex shrink-0 items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-full text-sm font-semibold nums",
                done && "bg-success text-white",
                active && "bg-primary text-primary-fg",
                !done && !active && "bg-border/60 text-muted",
              )}
            >
              {done ? <Check className="size-4" aria-hidden /> : i + 1}
            </span>
            <span className={cn("text-sm", active ? "font-semibold" : "text-muted", !active && "hidden sm:inline")}>{labels[k]}</span>
            {i < STEP_ORDER.length - 1 && <span className="mx-1 h-px w-4 bg-border sm:w-8" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
