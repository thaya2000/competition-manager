"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { apiPost } from "@/lib/api/client";
import { cn } from "@/lib/utils";

/** Two-option segmented control. Works signed out: setLocale only writes the cookie then. */
export function LanguageToggle() {
  const t = useTranslations("admin.login");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const opts = [{ v: "en" as const, label: t("english") }, { v: "ta" as const, label: t("tamil") }];
  return (
    <div role="group" aria-label={t("language")} className="inline-flex items-center gap-1 rounded-full border border-border bg-card/80 p-1 shadow-sm backdrop-blur">
      <Languages className="ml-2 size-4 text-muted" aria-hidden />
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          lang={o.v}
          aria-pressed={locale === o.v}
          disabled={pending}
          onClick={() => { if (locale !== o.v) start(async () => { await apiPost("/api/shell/set-locale", { locale: o.v }); router.refresh(); }); }}
          className={cn("press min-h-11 min-w-11 rounded-full px-3 text-sm font-medium", locale === o.v ? "bg-primary text-primary-fg shadow-sm" : "text-muted [@media(hover:hover)]:hover:bg-primary-soft")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
