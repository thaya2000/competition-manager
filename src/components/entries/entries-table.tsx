"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Ban, Printer, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EntrySheet } from "./entry-sheet";
import { StatusDialog } from "./status-dialog";

export type EntryListRow = {
  id: string;
  indexNumber: string;
  name: string;
  nameAlt: string | null;
  category: string;
  school: string;
  grade: string;
  competitions: string[];
  status: "REGISTERED" | "WITHDRAWN";
};

export function EntriesTable({ rows, canOrganize }: { rows: EntryListRow[]; canOrganize: boolean }) {
  const t = useTranslations("entries");
  const ts = useTranslations("common.status");
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [bulk, setBulk] = useState<"WITHDRAWN" | "REGISTERED" | null>(null);

  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected(allOn ? new Set() : new Set(rows.map((r) => r.id)));
  const selRows = rows.filter((r) => selected.has(r.id));
  const ids = selRows.map((r) => r.id);
  const anyActive = selRows.some((r) => r.status === "REGISTERED");
  const anyWithdrawn = selRows.some((r) => r.status === "WITHDRAWN");
  const slipsHref = ids.length ? `/registration/slip?id=${ids[0]}&ids=${ids.join(",")}` : "#";

  const check = (r: EntryListRow) => (
    <label className="-m-2 flex size-11 cursor-pointer items-center justify-center" onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={t("table.selectRow", { name: r.name })} />
    </label>
  );
  const status = (r: EntryListRow) => <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", r.status === "WITHDRAWN" ? "bg-danger-soft text-danger" : "bg-success-soft text-success")}>{ts(r.status)}</span>;
  const events = (r: EntryListRow) => r.competitions.map((c) => <span key={c} className="rounded-[8px] border border-border bg-background px-2 py-0.5 text-xs font-medium">{c}</span>);
  const open = (id: string) => setOpenId(id);
  const keyOpen = (e: React.KeyboardEvent, id: string) => { if (e.key === "Enter" && e.target === e.currentTarget) open(id); };

  return (
    <>
      {ids.length > 0 && (
        <div role="region" aria-live="polite" className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-[12px] border border-border bg-card p-2 shadow-[var(--shadow-md)]">
          <span className="nums px-2 text-sm font-medium">{t("bulk.selected", { count: ids.length })}</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button asChild variant="secondary" className="min-h-11"><Link href={slipsHref} target="_blank"><Printer aria-hidden />{t("bulk.printSlips")}</Link></Button>
            {anyActive && <Button variant="secondary" className="min-h-11 text-danger" onClick={() => setBulk("WITHDRAWN")}><Ban aria-hidden />{t("bulk.withdraw")}</Button>}
            {anyWithdrawn && <Button variant="secondary" className="min-h-11" onClick={() => setBulk("REGISTERED")}><RotateCcw aria-hidden />{t("bulk.restore")}</Button>}
            <Button variant="ghost" size="icon" className="size-11" aria-label={t("bulk.clear")} onClick={() => setSelected(new Set())}><X aria-hidden /></Button>
          </div>
        </div>
      )}

      {/* Tablet and up: table */}
      <div className="hidden overflow-x-auto rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)] md:block xl:overflow-visible">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-muted [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:border-b [&_th]:border-border [&_th]:bg-card [&_th:first-child]:rounded-tl-[20px] [&_th:last-child]:rounded-tr-[20px]">
            <tr>
              <th className="w-12 px-3 py-2"><label className="flex size-11 cursor-pointer items-center justify-center"><input type="checkbox" className="size-5 accent-[var(--primary)]" checked={allOn} onChange={toggleAll} aria-label={t("table.selectAll")} /></label></th>
              <th className="px-3 py-2 font-semibold">{t("table.index")}</th>
              <th className="px-3 py-2 font-semibold">{t("table.name")}</th>
              <th className="px-3 py-2 font-semibold">{t("table.category")}</th>
              <th className="px-3 py-2 font-semibold">{t("table.school")}</th>
              <th className="px-3 py-2 font-semibold">{t("table.grade")}</th>
              <th className="px-3 py-2 font-semibold">{t("table.competitions")}</th>
              <th className="px-3 py-2 font-semibold">{t("table.status")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                tabIndex={0}
                onClick={() => open(r.id)}
                onKeyDown={(e) => keyOpen(e, r.id)}
                className={cn("cursor-pointer border-b border-border last:border-0 [@media(hover:hover)]:hover:bg-primary-soft", selected.has(r.id) && "bg-primary-soft", r.status === "WITHDRAWN" && "text-muted")}
              >
                <td className="px-3 py-0.5">{check(r)}</td>
                <td className="nums whitespace-nowrap px-3 py-1.5 font-semibold text-primary">{r.indexNumber}</td>
                <td className="px-3 py-1.5"><div className="font-semibold leading-tight">{r.name}</div>{r.nameAlt && <div lang="ta" className="text-xs text-muted">{r.nameAlt}</div>}</td>
                <td className="px-3 py-1.5"><span className="inline-block rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">{r.category}</span></td>
                <td className="max-w-64 px-3 py-1.5 leading-snug">{r.school}</td>
                <td className="nums whitespace-nowrap px-3 py-1.5">{r.grade}</td>
                <td className="max-w-64 px-3 py-1.5">{r.competitions.length ? <div className="flex flex-wrap gap-1">{events(r)}</div> : <span className="text-muted">{t("table.none")}</span>}</td>
                <td className="px-3 py-1.5">{status(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone: cards */}
      <ul className="space-y-2 md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => open(r.id)}
              onKeyDown={(e) => keyOpen(e, r.id)}
              className={cn("press flex min-h-11 items-start gap-1 rounded-[12px] border border-border bg-card p-3 shadow-sm", selected.has(r.id) && "border-primary bg-primary-soft")}
            >
              <div className="pt-0.5">{check(r)}</div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><div className="break-words font-medium">{r.name}</div>{r.nameAlt && <div lang="ta" className="text-xs text-muted">{r.nameAlt}</div>}</div>
                  {status(r)}
                </div>
                <div className="nums text-sm font-medium text-primary">{r.indexNumber}<span className="font-normal text-muted">, {r.category}, {r.grade}</span></div>
                <div className="text-sm text-muted">{r.school}</div>
                {r.competitions.length > 0 && <div className="flex flex-wrap gap-1">{events(r)}</div>}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <EntrySheet entryId={openId} onClose={() => setOpenId(null)} canOrganize={canOrganize} onChanged={() => router.refresh()} />
      {bulk && (
        <StatusDialog
          open
          onOpenChange={(o) => !o && setBulk(null)}
          entryIds={ids.filter((id) => rows.find((r) => r.id === id)?.status !== bulk)}
          status={bulk}
          onDone={() => { setSelected(new Set()); router.refresh(); }}
        />
      )}
    </>
  );
}
