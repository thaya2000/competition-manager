"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * USAGE: <Countdown endsAt={Date | ISO string | ms} onEnd={() => ...} warnAtSeconds={60} />
 * Or a fixed duration from mount: <Countdown durationSeconds={300} />. Renders mm:ss in tabular numbers; turns warning
 * then danger colour near the end; announces only "time is up" to assistive tech (not every second).
 */
export function Countdown({
  endsAt, durationSeconds, onEnd, warnAtSeconds = 60, className,
}: {
  endsAt?: Date | string | number;
  durationSeconds?: number;
  onEnd?: () => void;
  warnAtSeconds?: number;
  className?: string;
}) {
  const t = useTranslations("ui");
  const [target] = React.useState(() =>
    endsAt != null ? new Date(endsAt).getTime() : Date.now() + (durationSeconds ?? 0) * 1000,
  );
  const [now, setNow] = React.useState(() => Date.now());
  const ended = React.useRef(false);

  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  const left = Math.max(0, Math.ceil((target - now) / 1000));
  React.useEffect(() => {
    if (left === 0 && !ended.current) {
      ended.current = true;
      onEnd?.();
    }
  }, [left, onEnd]);

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <span
      role="timer"
      aria-label={t("countdown.label")}
      className={cn(
        "nums inline-flex items-baseline gap-1 font-semibold",
        left === 0 ? "text-danger" : left <= 10 ? "text-danger" : left <= warnAtSeconds ? "text-warning" : "text-foreground",
        className,
      )}
    >
      {mm}:{ss}
      <span className="sr-only" aria-live="assertive">{left === 0 ? t("countdown.ended") : ""}</span>
    </span>
  );
}
