import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "info" | "primary" | "success" | "gold" | "warning" | "danger";

const TONE: Record<Tone, string> = {
  neutral: "bg-border/60 text-muted",
  info: "bg-info-soft text-info",
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  gold: "bg-accent-soft text-accent",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

/** Round status → tone, consistent across every list (README 8.2). */
export const ROUND_STATUS_TONE: Record<string, Tone> = {
  DRAFT: "neutral",
  SEATED: "info",
  MARKING: "primary",
  LOCKED: "success",
  PUBLISHED: "gold",
};

export function Pill({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", TONE[tone], className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {children}
    </span>
  );
}

/** Status conveyed by text, never colour alone. Labels come from messages `common.status.<KEY>`. */
export function StatusBadge({ status, tone }: { status: string; tone?: Tone }) {
  const t = useTranslations("common.status");
  return <Pill tone={tone ?? ROUND_STATUS_TONE[status] ?? "neutral"}>{t(status)}</Pill>;
}

export function MedalBadge({ place, className }: { place: number; className?: string }) {
  const color = place === 1 ? "var(--medal-1)" : place === 2 ? "var(--medal-2)" : place === 3 ? "var(--medal-3)" : "var(--border)";
  return (
    <span
      aria-label={`#${place}`}
      className={cn("nums inline-flex size-8 items-center justify-center rounded-full text-sm font-bold", place <= 3 ? "text-white" : "text-muted", className)}
      style={{ background: color, boxShadow: place <= 3 ? "inset 0 1px 0 rgb(255 255 255 / .35), 0 1px 2px rgb(0 0 0 / .2)" : undefined }}
    >
      {place}
    </span>
  );
}
