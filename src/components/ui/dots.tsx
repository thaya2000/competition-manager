import { cn } from "@/lib/utils";

/** The app's one "working" sign: three dots rising in a wave. Takes the text colour. */
export function Dots({ className }: { className?: string }) {
  return (
    <span className={cn("dots", className)} aria-hidden>
      <i /><i /><i />
    </span>
  );
}
