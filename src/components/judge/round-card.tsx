"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, ChevronRight, Clock, DoorOpen, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { JudgeRoundCard } from "./types";

export function JudgeRoundCardView({ card }: { card: JudgeRoundCard }) {
  const t = useTranslations("judge.rounds");
  const f = useFormatter();
  const closed = card.status === "LOCKED" || card.status === "PUBLISHED";
  const stage = card.submitted ? "submitted" : closed ? "closed" : card.done > 0 ? "inProgress" : "notStarted";
  const pct = card.total > 0 ? Math.round((card.done / card.total) * 100) : 0;
  const tone = {
    submitted: "bg-success-soft text-success",
    closed: "bg-border text-muted",
    inProgress: "bg-info-soft text-info",
    notStarted: "bg-primary-soft text-primary",
  }[stage];
  const Icon = stage === "submitted" ? CheckCircle2 : stage === "closed" ? Lock : null;

  return (
    <Link
      href={`/judge/rounds/marking?id=${card.roundId}`}
      className="press block rounded-2xl border border-border bg-card p-4 shadow-sm [@media(hover:hover)]:hover:border-primary/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">{card.category}</p>
          <h2 className="mt-0.5 text-xl font-semibold">{card.competition}</h2>
          <p className="text-sm text-muted">{card.roundLabel}</p>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", tone)}>
          {Icon && <Icon className="size-3.5" aria-hidden />}
          {t(`stage.${stage}`)}
        </span>
      </div>

      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <div className="flex items-center gap-1.5">
          <DoorOpen className="size-4" aria-hidden />
          <dd>{card.room ? t("room", { name: card.room }) : t("noRoom")}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock className="size-4" aria-hidden />
          <dd className="nums">{card.scheduledAt ? f.dateTime(new Date(card.scheduledAt), { hour: "numeric", minute: "2-digit" }) : t("noTime")}</dd>
        </div>
      </dl>

      <div className="mt-4 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-border" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className={cn("h-full rounded-full", card.submitted ? "bg-success" : "bg-primary")} style={{ width: `${pct}%` }} />
        </div>
        <ChevronRight className="size-5 text-muted" aria-hidden />
      </div>
      <p className="nums mt-1.5 text-xs text-muted">{t("progress", { done: card.done, total: card.total })}</p>
    </Link>
  );
}
