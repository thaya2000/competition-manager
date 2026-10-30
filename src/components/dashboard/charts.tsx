"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { useL, useReducedMotion } from "./hooks";
import type { DashboardSnapshot } from "@/server/queries/dashboard";

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };
const tooltipStyle = {
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  boxShadow: "var(--shadow-md)",
  color: "var(--foreground)",
  fontSize: 13,
};

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <div className="h-64 px-2 pb-4 pt-4 sm:px-4" role="img" aria-label={title}>{children}</div>
    </Card>
  );
}

export function Charts({ charts }: { charts: DashboardSnapshot["charts"] }) {
  const t = useTranslations("dashboard.charts");
  const locale = useLocale();
  const l = useL();
  const reduced = useReducedMotion();
  const empty = charts.overTime.length === 0;
  if (empty) {
    return (
      <Card className="p-5 sm:p-6">
        <EmptyState
          icon={<BarChart3 />}
          title={t("emptyTitle")}
          description={t("emptyDesc")}
          actions={<Button asChild className="min-h-11"><Link href="/registration/register">{t("emptyAction")}</Link></Button>}
        />
      </Card>
    );
  }
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const fmtDay = (v: string) => day.format(new Date(`${v}T00:00:00Z`));
  const bars = charts.perCategory.map((c) => ({ name: l(c.name), code: c.code, count: c.count }));
  const animate = !reduced;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title={t("perCategory")}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 360, height: 220 }}>
          <BarChart data={bars} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="code" tick={tick} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} width={40} />
            <Tooltip cursor={{ fill: "var(--primary-soft)" }} contentStyle={tooltipStyle} labelFormatter={(_, p) => p?.[0]?.payload?.name ?? ""} formatter={(v) => [v, t("entries")]} />
            <Bar dataKey="count" fill="var(--primary)" radius={[6, 6, 0, 0]} maxBarSize={44} isAnimationActive={animate} animationDuration={600} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
      <ChartCard title={t("overTime")}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 360, height: 220 }}>
          <AreaChart data={charts.overTime} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <defs>
              <linearGradient id="reg-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="date" tickFormatter={fmtDay} tick={tick} tickLine={false} axisLine={false} minTickGap={32} />
            <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} width={40} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(v) => fmtDay(String(v))}
              formatter={(v, name) => [v, name === "total" ? t("total") : t("daily")]}
            />
            <Area type="monotone" dataKey="total" stroke="var(--primary)" strokeWidth={2} fill="url(#reg-fill)" isAnimationActive={animate} animationDuration={700} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
