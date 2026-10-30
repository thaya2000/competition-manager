"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, Trophy, Tv, Hourglass } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { Pill } from "@/components/status-badge";
import { useL } from "./hooks";
import { ResultCardView } from "./result-card";
import type { DashboardSnapshot } from "@/server/queries/dashboard";

export function LiveResults({ cards }: { cards: DashboardSnapshot["live"] }) {
  const t = useTranslations("dashboard.results");
  return (
    <section aria-labelledby="live-title">
      <Card>
        <CardHeader>
          <div>
            <CardTitle id="live-title" className="flex items-center gap-2 text-lg">
              <Trophy className="size-5 text-accent" aria-hidden />
              {t("title")}
            </CardTitle>
            <CardDescription>{t("desc")}</CardDescription>
          </div>
          <Button asChild variant="secondary" className="min-h-11 shrink-0">
            <Link href="/board">
              <Tv aria-hidden />
              {t("openBoard")}
            </Link>
          </Button>
        </CardHeader>
        <div className="p-5 sm:p-6">
          {cards.length === 0 ? (
            <EmptyState icon={<Trophy />} title={t("emptyTitle")} description={t("emptyDesc")} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {cards.map((c, i) => (
                <ResultCardView key={c.roundId} card={c} style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }} />
              ))}
            </div>
          )}
        </div>
      </Card>
    </section>
  );
}

export function AwaitingApproval({ items }: { items: DashboardSnapshot["awaiting"] }) {
  const t = useTranslations("dashboard.awaiting");
  const l = useL();
  return (
    <section aria-labelledby="awaiting-title">
      <Card>
        <CardHeader>
          <div>
            <CardTitle id="awaiting-title" className="flex items-center gap-2">
              <Hourglass className="size-4 text-warning" aria-hidden />
              {t("title")}
            </CardTitle>
            <CardDescription>{t("desc")}</CardDescription>
          </div>
          {items.length > 0 && <Pill tone="warning">{items.length}</Pill>}
        </CardHeader>
        <div className="px-2 pb-2 pt-3 sm:px-3">
          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted">{t("emptyTitle")}. {t("emptyDesc")}</p>
          ) : (
            <ul>
              {items.map((a) => (
                <li key={a.roundId}>
                  <Link href="/results" className="press flex min-h-14 items-center gap-3 rounded-[10px] px-3 py-2 [@media(hover:hover)]:hover:bg-primary-soft">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-snug">{l(a.competition)}</p>
                      <p className="text-xs text-muted">
                        {l(a.category)} · {t("participants", { count: a.participants })}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                      {t("review")}
                      <ArrowRight className="size-4" aria-hidden />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </section>
  );
}
