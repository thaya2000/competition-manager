"use client";

import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/api/client";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "en", label: "EN" },
  { value: "ta", label: "தமிழ்" },
] as const;

export function JudgeLocaleToggle() {
  const t = useTranslations("judge");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-label={t("language")} className="inline-flex rounded-full border border-border bg-card p-0.5 shadow-sm">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={locale === o.value}
          disabled={pending}
          onClick={() => start(async () => { await apiPost("/api/shell/set-locale", { locale: o.value }); router.refresh(); })}
          className={cn(
            "press min-h-11 min-w-12 rounded-full px-3 text-sm font-semibold",
            locale === o.value ? "bg-primary text-primary-fg" : "text-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
