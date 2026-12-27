"use client";

import * as React from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { FileText, Gavel, Layers, Swords, Tablet } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { PagingBar } from "@/components/ui/paging-bar";
import { RoundTags, TimeAndRoom } from "./round-bits";
import { ReasonDialog } from "@/components/reason-dialog";
import { localized } from "@/lib/i18n/localized";
import { cn } from "@/lib/utils";
import { setMarkSource } from "@/lib/api/judges";
import type { RoundJudgeSetup } from "@/lib/api/judges";

const SOURCES = [["PAPER", FileText], ["DIGITAL", Tablet], ["BOTH", Layers]] as const;

/** Per-round Paper / Digital / Both switch. Going back to paper only needs a reason (audited). */
export function RoundsSetup({ rounds }: { rounds: RoundJudgeSetup[] }) {
  const t = useTranslations("judges");
  const locale = useLocale();
  const fmt = useFormatter();
  const [pending, start] = React.useTransition();
  const [at, setAt] = React.useState(0);
  const [size, setSize] = React.useState(10);
  const [toPaper, setToPaper] = React.useState<RoundJudgeSetup | null>(null);

  const change = (r: RoundJudgeSetup, source: "PAPER" | "DIGITAL" | "BOTH") => {
    if (source === r.markSource) return;
    if (source === "PAPER") { setToPaper(r); return; }
    start(async () => {
      const res = await setMarkSource({ roundId: r.id, source });
      if (!res.ok) toast.error(t(`errors.${res.error}`)); else toast.success(t("rounds.switched"));
    });
  };

  if (rounds.length === 0) {
    return <EmptyState icon={<Swords />} title={t("roundsEmptyTitle")} description={t("roundsEmptyDesc")} actions={<Button asChild><Link href="/competition/rounds">{t("roundsEmptyAction")}</Link></Button>} />;
  }

  const label = (r: RoundJudgeSetup) => `${localized(locale, r.competition.name, r.competition.nameTa)}, ${r.label}`;

  const pages = Math.max(1, Math.ceil(rounds.length / size));
  const page = Math.min(at, pages - 1);

  return (
    <>
      <Card className="overflow-hidden p-0">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="bg-primary-soft text-[11px] font-bold uppercase tracking-wide text-primary">
            <tr className="[&>th]:px-4 [&>th]:py-3">
              <th scope="col" className="min-[1440px]:hidden">{t("assign.round")}</th>
              <th scope="col" className="hidden min-[1440px]:table-cell">{t("table.event")}</th>
              <th scope="col" className="hidden w-52 min-[1440px]:table-cell">{t("table.age")}</th>
              <th scope="col" className="hidden w-48 lg:table-cell min-[1440px]:w-32">{t("table.time")}</th>
              <th scope="col" className="hidden w-28 min-[1440px]:table-cell">{t("table.room")}</th>
              <th scope="col" className="hidden w-24 md:table-cell">{t("tabs.judges")}</th>
              <th scope="col" className="hidden w-28 md:table-cell">{t("table.status")}</th>
              <th scope="col" className="w-40 lg:w-[17rem]">{t("rounds.mark")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {rounds.slice(page * size, (page + 1) * size).map((r) => {
              const locked = r.status === "LOCKED" || r.status === "PUBLISHED";
              const at = r.scheduledAt ? new Date(r.scheduledAt) : null;
              const clockTime = at ? fmt.dateTime(at, { hour: "numeric", minute: "2-digit" }) : null;
              const date = at ? fmt.dateTime(at, { weekday: "short", day: "numeric", month: "short" }) : null;
              const category = localized(locale, r.category.name, r.category.nameTa);
              const name = localized(locale, r.competition.name, r.competition.nameTa);
              return (
                <tr key={r.id} className="transition-colors [&>td]:px-4 [&>td]:py-2.5 [@media(hover:hover)]:hover:bg-primary-soft/50">
                  <td>
                    <div className="flex min-h-11 items-center gap-3">
                      {/* the same round badge as a judge's, with the event's initials */}
                      <span aria-hidden className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-xs font-bold text-white shadow-sm sm:flex">
                        {[...name].slice(0, 2).join("").toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="break-words font-bold leading-5">{name}</p>
                        <span className="mt-1 block min-[1440px]:hidden"><RoundTags category={category} round={r.label} /></span>
                      </div>
                    </div>
                  </td>
                  <td className="hidden min-[1440px]:table-cell">
                    <span className="inline-block rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">{category}</span>
                    <p className="mt-0.5 pl-0.5 text-xs text-muted">{r.label}</p>
                  </td>
                  <td className="hidden lg:table-cell">
                    <span className="min-[1440px]:hidden"><TimeAndRoom time={[date, clockTime].filter(Boolean).join(", ") || null} room={r.room?.name} /></span>
                    <span className="nums hidden min-[1440px]:block">
                      {at
                        ? <><span className="block text-sm font-bold leading-5">{clockTime}</span><span className="block text-xs text-muted">{date}</span></>
                        : <span className="text-xs text-muted">{t("table.notSet")}</span>}
                    </span>
                  </td>
                  <td className="hidden text-muted min-[1440px]:table-cell">{r.room?.name}</td>
                  <td className="hidden md:table-cell">
                    <span className={cn("nums inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold", r.judgeCount === 0 ? "text-warning" : "text-muted")}>
                      <Gavel className="size-3.5 shrink-0" aria-hidden />{r.judgeCount === 0 ? t("rounds.none") : r.judgeCount}
                      {r.submittedSheets > 0 && <span className="rounded-full bg-success-soft px-2 text-success">{t("rounds.sheets", { count: r.submittedSheets })}</span>}
                    </span>
                  </td>
                  <td className="hidden md:table-cell"><StatusBadge status={r.status} /></td>
                  <td>
                    <div role="radiogroup" aria-label={`${t("rounds.mark")}: ${label(r)}`} className="flex rounded-full bg-primary-soft/60 p-0.5">
                      {SOURCES.map(([s, Icon]) => (
                        <button
                          key={s}
                          type="button"
                          role="radio"
                          aria-checked={r.markSource === s}
                          aria-label={t(`source.${s}`)}
                          title={t(`source.${s}`)}
                          disabled={locked || pending}
                          onClick={() => change(r, s)}
                          className={cn("press flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-xs font-bold disabled:opacity-60", r.markSource === s ? "bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-sm" : "text-muted [@media(hover:hover)]:hover:text-foreground")}
                        >
                          <Icon className="size-4 shrink-0" aria-hidden />
                          <span className="hidden lg:inline">{t(`source.${s}`)}</span>
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <PagingBar className="mt-3" page={page + 1} pageCount={pages} total={rounds.length} size={size} onPage={(p) => setAt(p - 1)} onSize={(n) => { setSize(n); setAt(0); }} />

      <ReasonDialog
        open={!!toPaper}
        onOpenChange={(o) => { if (!o) setToPaper(null); }}
        title={toPaper ? t("rounds.toPaperTitle", { round: label(toPaper) }) : ""}
        description={t("rounds.toPaperDesc")}
        confirmLabel={t("rounds.toPaperConfirm")}
        onSubmit={async (reason) => {
          if (!toPaper) return;
          const res = await setMarkSource({ roundId: toPaper.id, source: "PAPER", reason });
          if (!res.ok) { toast.error(t(`errors.${res.error}`)); throw new Error(res.error); }
          toast.success(t("rounds.switched"));
        }}
      />
    </>
  );
}
