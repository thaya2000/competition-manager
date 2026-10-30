import { notFound } from "next/navigation";
import { AttendanceLists, DoorLists } from "@/components/print/roll-lists";
import { MarkSheets } from "@/components/print/mark-sheets";
import { PrintToolbar } from "@/components/print/print-toolbar";
import { Slips } from "@/components/print/slips";
import { can } from "@/lib/auth/permissions";
import { currentUser } from "@/lib/auth/session";
import { docTranslator } from "@/lib/pdf/i18n";
import { printParamsSchema } from "@/lib/pdf/params";
import { canonicalPrintPath, verifyPrintToken } from "@/lib/pdf/token";
import { getPrintRounds, getPrintSlips } from "@/server/queries/print";

type SP = Record<string, string | string[] | undefined>;

async function authorized(kind: string, sp: SP) {
  const token = Array.isArray(sp.token) ? sp.token[0] : sp.token;
  if (token) return verifyPrintToken(token, canonicalPrintPath(`/print/${kind}`, sp));
  return can(await currentUser(), "planning.manage");
}

export default async function PrintPage({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<SP> }) {
  const { kind } = await params;
  const sp = await searchParams;
  const first = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const parsed = printParamsSchema.safeParse({ kind, scope: first("scope"), id: first("id"), edition: first("edition"), locale: first("locale") ?? "en" });
  if (!parsed.success || !(await authorized(kind, sp))) notFound();
  const p = parsed.data;
  const t = docTranslator(p.locale);
  const bare = first("bare") === "1";

  const toolbar = !bare && <PrintToolbar label={t("toolbarPrint")} hint={t("toolbarHint")} />;
  const empty = (
    <div className="pr-empty" lang={p.locale}>
      <h1>{t("emptyTitle")}</h1>
      <p>{t("emptyDesc")}</p>
    </div>
  );

  if (p.kind === "slips") {
    const data = await getPrintSlips(p.edition, p.scope, p.id, p.locale);
    if (!data) notFound();
    return (
      <div lang={p.locale}>
        {toolbar}
        {data.slips.length === 0 ? empty : <main><Slips ctx={data.context} slips={data.slips} t={t} locale={p.locale} /></main>}
      </div>
    );
  }

  const data = await getPrintRounds(p.edition, p.scope, p.id, p.locale);
  if (!data) notFound();
  const View = p.kind === "marksheets" ? MarkSheets : p.kind === "attendance" ? AttendanceLists : DoorLists;
  return (
    <div lang={p.locale}>
      {toolbar}
      {!bare && data.empty > 0 && data.rounds.length > 0 && <p className="pr-note">{t("skipped", { count: data.empty })}</p>}
      {data.rounds.length === 0 ? empty : <main><View ctx={data.context} rounds={data.rounds} t={t} locale={p.locale} /></main>}
    </div>
  );
}
