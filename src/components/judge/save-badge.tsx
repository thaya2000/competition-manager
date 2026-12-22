"use client";

import { Dots } from "@/components/ui/dots";
import { useTranslations } from "next-intl";
import { CheckCircle2, CloudOff, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SaveState } from "./use-draft-saver";

export function SaveBadge({ state, unsaved, onRetry }: { state: SaveState; unsaved: number; onRetry: () => void }) {
  const t = useTranslations("judge.save");
  if (state === "idle" && unsaved === 0) return <span className="min-h-11" />;
  const offline = state === "offline";
  const error = state === "error";
  const saving = state === "saving" || (unsaved > 0 && !offline && !error);
  const label = offline ? t("offline") : error ? t("failed") : saving ? t("saving") : t("saved");
  const Icon = offline ? CloudOff : error ? TriangleAlert : CheckCircle2;
  const tone = offline || error ? "bg-warning-soft text-warning" : saving ? "bg-primary-soft text-primary" : "bg-success-soft text-success";
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-1.5">
      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold", tone)}>
        {saving && !offline && !error ? <Dots /> : <Icon className="size-3.5" aria-hidden />}
        {label}
      </span>
      {(offline || error) && (
        <button type="button" onClick={onRetry} className="press min-h-11 rounded-full px-2 text-xs font-semibold text-primary">
          {t("retryNow")}
        </button>
      )}
    </div>
  );
}
