"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Keyboard, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { DEFAULT_SIZE, PagingBar } from "@/components/ui/paging-bar";
import { Tabs } from "@/components/ui/tabs";
import type { MarkableRound } from "@/lib/api/marks";
import { cn } from "@/lib/utils";

const VIEWS = ["todo", "done", "all"] as const;
type View = (typeof VIEWS)[number];

const isDone = (r: MarkableRound) => r.status === "LOCKED" || r.status === "PUBLISHED" || (r.judges > 0 && r.submitted >= r.judges);

/** Step 1 of mark entry: pick a round. What still needs typing comes first. */
export function RoundList({ rounds }: { rounds: MarkableRound[] }) {
  const t = useTranslations("marks");
  const [view, setView] = useState<View>("todo");
  const [at, setAt] = useState(1);
  const [size, setSize] = useState(DEFAULT_SIZE);
  if (rounds.length === 0) {
    return <EmptyState icon={<Keyboard />} title={t("empty.title")} description={t("empty.body")} />;
  }
  const lists: Record<View, MarkableRound[]> = { todo: rounds.filter((r) => !isDone(r)), done: rounds.filter(isDone), all: rounds };
  const list = lists[view];
  const pages = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(at, pages);
  return (
    <Tabs value={view} onValueChange={(v) => { setView(v as View); setAt(1); }} items={VIEWS.map((v) => ({ value: v, label: t(`list.${v}`), count: lists[v].length }))}>
      <div className="mt-2">
        {list.length === 0 ? (
          <EmptyState icon={<Keyboard />} title={t(view === "done" ? "list.noneDone" : "list.allDone")} />
        ) : (
          <>
            <div className="overflow-hidden rounded-[18px] border border-border bg-card shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-primary-soft text-[11px] font-bold uppercase tracking-wide text-primary">
                  <tr className="[&>th]:px-4 [&>th]:py-3">
                    <th scope="col">{t("list.event")}</th>
                    <th scope="col" className="hidden w-40 min-[1440px]:table-cell">{t("list.room")}</th>
                    <th scope="col" className="hidden w-32 lg:table-cell">{t("list.people")}</th>
                    <th scope="col" className="w-28 sm:w-40">{t("list.sheets")}</th>
                    <th scope="col" className="hidden w-32 md:table-cell">{t("list.status")}</th>
                    <th scope="col" className="w-10"><span className="sr-only">{t("list.open")}</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {list.slice((page - 1) * size, page * size).map((r) => (
                    <tr key={r.id} className="group relative transition-colors [&>td]:px-4 [&>td]:py-2.5 [@media(hover:hover)]:hover:bg-primary-soft/50">
                      <td>
                        <div className="flex min-h-11 items-center gap-3">
                          <span aria-hidden className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-xs font-bold text-white shadow-sm sm:flex">
                            {[...r.competition].slice(0, 2).join("").toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            {/* the link covers the whole row */}
                            <Link href={`/competition/marks?round=${r.id}`} className="break-words font-bold leading-5 after:absolute after:inset-0">{r.competition}</Link>
                            <p className="mt-1 flex flex-wrap items-center gap-1 text-[11px] font-semibold">
                              <span className="rounded-full bg-primary-soft px-2 text-primary">{r.category}</span>
                              <span className="rounded-full border border-border px-2 text-muted">{r.label}</span>
                              {r.markSource === "DIGITAL" && <span title={t("card.digital")} className="inline-flex text-warning"><Smartphone className="size-3.5" aria-label={t("card.digital")} /></span>}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden text-muted min-[1440px]:table-cell">{r.roomName}</td>
                      <td className="nums hidden lg:table-cell"><b className="text-base">{r.seats}</b></td>
                      <td>
                        {r.judges === 0 ? <p className="text-xs font-semibold text-warning">{t("list.noJudges")}</p> : <p className="nums text-xs font-semibold">{t("card.sheets", { done: r.submitted, total: r.judges })}</p>}
                        <span aria-hidden className="mt-1.5 flex max-w-24 gap-1">
                          {Array.from({ length: r.judges }, (_, i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < r.submitted ? "bg-success" : "bg-border")} />)}
                        </span>
                      </td>
                      <td className="hidden md:table-cell"><StatusBadge status={r.status} /></td>
                      <td className="!px-2">
                        <ChevronRight aria-hidden className="size-5 text-primary transition-transform [@media(hover:hover)]:group-hover:translate-x-0.5" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PagingBar className="mt-3" page={page} pageCount={pages} total={list.length} size={size} onPage={setAt} onSize={(n) => { setSize(n); setAt(1); }} />
          </>
        )}
      </div>
    </Tabs>
  );
}
