"use client";

import { useLocale, useTranslations } from "next-intl";
import { MedalBadge } from "@/components/status-badge";
import { cn } from "@/lib/utils";
import { useL } from "./hooks";
import type { ResultCard } from "@/server/queries/dashboard";

/** One competition's podium. Winner row sits on a soft gold surface; names and schools wrap, never truncate. */
export function ResultCardView({ card, className, style }: { card: ResultCard; className?: string; style?: React.CSSProperties }) {
  const t = useTranslations("dashboard.results");
  const locale = useLocale();
  const l = useL();
  const fmt = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <article style={style} className={cn("animate-in overflow-hidden rounded-[12px] border border-border bg-card shadow-sm", className)}>
      <header className="border-b border-border px-5 pb-3 pt-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{l(card.category)}</p>
        <h3 className="mt-0.5 text-base font-semibold leading-snug">{l(card.competition)}</h3>
      </header>
      <ol>
        {card.places.map((p, i) => (
          <li
            key={`${p.place}-${i}`}
            className={cn("flex items-center gap-3 px-5 py-3", i > 0 && "border-t border-border/60", p.place === 1 && "bg-accent-soft")}
          >
            <MedalBadge place={p.place} />
            <span className="sr-only">{t("place", { place: p.place })}</span>
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-snug">{l(p.name)}</p>
              <p className="text-xs text-muted">{p.school}</p>
            </div>
            {p.score !== null && (
              <span className="nums text-right text-sm font-semibold" title={t("score")}>
                {fmt.format(p.score)}
              </span>
            )}
          </li>
        ))}
      </ol>
    </article>
  );
}
