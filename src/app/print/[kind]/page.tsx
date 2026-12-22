"use client";

import { Suspense, use } from "react";
import { notFound, useSearchParams } from "next/navigation";
import { AttendanceLists, DoorLists } from "@/components/print/roll-lists";
import { MarkSheets } from "@/components/print/mark-sheets";
import { PrintToolbar } from "@/components/print/print-toolbar";
import { Slips } from "@/components/print/slips";
import { Loaded, useApi } from "@/components/setup/staff-page";
import { docTranslator } from "@/lib/pdf/i18n";
import { printParamsSchema, type PrintParams } from "@/lib/pdf/params";
import type { PrintContext, PrintRound, PrintSlip } from "@/lib/api/planning-types";

type Data = { context: PrintContext; rounds: PrintRound[]; slips: PrintSlip[]; empty: number };

/** The on-screen preview of what the server renders to PDF. */
function Sheets({ p, bare }: { p: PrintParams; bare: boolean }) {
  const t = docTranslator(p.locale);
  const query = new URLSearchParams({ editionId: p.edition, scope: p.scope, locale: p.locale, ...(p.id ? { id: p.id } : {}) });
  const data = useApi<Data>(`/api/print/${p.kind === "slips" ? "get-print-slips" : "get-print-rounds"}?${query}`);
  const toolbar = !bare && <PrintToolbar label={t("toolbarPrint")} hint={t("toolbarHint")} />;
  const empty = (
    <div className="pr-empty" lang={p.locale}>
      <h1>{t("emptyTitle")}</h1>
      <p>{t("emptyDesc")}</p>
    </div>
  );

  return (
    <Loaded query={data}>
      {(d) => {
        if (!d) notFound();
        if (p.kind === "slips")
          return (
            <div lang={p.locale}>
              {toolbar}
              {d.slips.length === 0 ? empty : <main><Slips ctx={d.context} slips={d.slips} t={t} locale={p.locale} /></main>}
            </div>
          );
        const View = p.kind === "marksheets" ? MarkSheets : p.kind === "attendance" ? AttendanceLists : DoorLists;
        return (
          <div lang={p.locale}>
            {toolbar}
            {!bare && d.empty > 0 && d.rounds.length > 0 && <p className="pr-note">{t("skipped", { count: d.empty })}</p>}
            {d.rounds.length === 0 ? empty : <main><View ctx={d.context} rounds={d.rounds} t={t} locale={p.locale} /></main>}
          </div>
        );
      }}
    </Loaded>
  );
}

function FromUrl({ kind }: { kind: string }) {
  const sp = useSearchParams();
  const parsed = printParamsSchema.safeParse({ kind, scope: sp.get("scope") ?? undefined, id: sp.get("id") ?? undefined, edition: sp.get("edition") ?? undefined, locale: sp.get("locale") ?? "en" });
  if (!parsed.success) notFound();
  return <Sheets p={parsed.data} bare={sp.get("bare") === "1"} />;
}

export default function PrintPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = use(params);
  return (
    <Suspense>
      <FromUrl kind={kind} />
    </Suspense>
  );
}
