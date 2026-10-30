"use client";

import { useTranslations } from "next-intl";
import { ScrollText } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardSnapshot } from "@/server/queries/dashboard";

export function CertificatesCard({ rows }: { rows: DashboardSnapshot["certificates"] }) {
  const t = useTranslations("dashboard.certificates");
  const none = rows.every((r) => r.generated === 0);
  return (
    <section aria-labelledby="certs-title">
      <Card>
        <CardHeader>
          <div>
            <CardTitle id="certs-title" className="flex items-center gap-2">
              <ScrollText className="size-4 text-accent" aria-hidden />
              {t("title")}
            </CardTitle>
            <CardDescription>{t("desc")}</CardDescription>
          </div>
        </CardHeader>
        {none ? (
          <div className="px-5 py-6 sm:px-6">
            <p className="font-medium">{t("emptyTitle")}</p>
            <p className="text-sm text-muted">{t("emptyDesc")}</p>
          </div>
        ) : (
          <ul className="space-y-5 px-5 py-5 sm:px-6">
            {rows.map((r) => {
              const pct = r.generated === 0 ? 0 : Math.round((r.printed / r.generated) * 100);
              return (
                <li key={r.kind}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-medium">{t(r.kind)}</p>
                    <p className="nums text-sm text-muted">{t("generated", { count: r.generated })}</p>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-border" role="progressbar" aria-label={t("printed")} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-[var(--ease-out)]" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="nums mt-1.5 text-xs text-muted">{t("printed")}: {r.printed} / {r.generated}</p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </section>
  );
}
