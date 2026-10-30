"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Pill } from "@/components/status-badge";
import type { DashboardSnapshot } from "@/server/queries/dashboard";

export function AlertsPanel({ alerts }: { alerts: DashboardSnapshot["alerts"] }) {
  const t = useTranslations("dashboard.alerts");
  return (
    <section aria-labelledby="alerts-title">
      <Card>
        <CardHeader>
          <CardTitle id="alerts-title" className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-warning" aria-hidden />
            {t("title")}
          </CardTitle>
          {alerts.length > 0 && <Pill tone="warning">{alerts.reduce((n, a) => n + a.items.length, 0)}</Pill>}
        </CardHeader>
        {alerts.length === 0 ? (
          <div className="flex items-center gap-3 px-5 py-6 sm:px-6">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-soft text-success"><CheckCircle2 className="size-5" aria-hidden /></span>
            <div>
              <p className="font-medium">{t("allClear")}</p>
              <p className="text-sm text-muted">{t("allClearDesc")}</p>
            </div>
          </div>
        ) : (
          <div className="space-y-4 px-2 pb-3 pt-3 sm:px-3">
            {alerts.map((g) => (
              <div key={g.kind}>
                <h4 className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-warning">{t(`${g.kind}.title`)}</h4>
                <ul>
                  {g.items.map((it) => (
                    <li key={it.key}>
                      <Link href={g.href} className="press flex min-h-11 items-center gap-3 rounded-[10px] px-3 py-2 [@media(hover:hover)]:hover:bg-warning-soft">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium leading-snug">{it.label}</p>
                          <p className="text-xs text-muted">{t(`${g.kind}.item`, it.values)}</p>
                        </div>
                        <span className="text-sm font-medium text-primary">{t("review")}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}
