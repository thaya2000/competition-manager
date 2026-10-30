import ExcelJS from "exceljs";
import { getLocale, getTranslations } from "next-intl/server";
import { requireCan } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { db } from "@/lib/db";
import { getCompetitionResults, listResultCompetitions } from "@/server/queries/results";

export const dynamic = "force-dynamic";

const sheetName = (s: string, used: Set<string>) => {
  let base = s.replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || "Sheet";
  let n = 2;
  while (used.has(base.toLowerCase())) base = `${base.slice(0, 25)} ${n++}`;
  used.add(base.toLowerCase());
  return base;
};

/** XLSX of results. ?competitionId=... for one competition, otherwise the whole current edition. */
export async function GET(req: Request) {
  try {
    await requireCan("dashboard.view");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const edition = await currentEdition();
  if (!edition) return new Response("No edition", { status: 404 });
  const [locale, t] = await Promise.all([getLocale(), getTranslations("results")]);
  const competitionId = new URL(req.url).searchParams.get("competitionId");

  let ids: string[];
  if (competitionId) {
    const owned = await db.competition.findFirst({ where: { id: competitionId, ageCategory: { editionId: edition.id } }, select: { id: true } });
    if (!owned) return new Response("Not found", { status: 404 });
    ids = [owned.id];
  } else {
    ids = (await listResultCompetitions(edition.id, locale)).map((c) => c.id);
  }

  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();
  for (const id of ids) {
    const comp = await getCompetitionResults(id, locale);
    if (!comp) continue;
    for (const round of comp.rounds) {
      if (round.rows.every((r) => r.average === null) && round.status === "DRAFT") continue;
      const ws = wb.addWorksheet(sheetName(`${comp.category} ${comp.name} ${round.label}`, used));
      ws.addRow([t("export.title", { competition: comp.name, category: comp.category, round: round.label })]).font = { bold: true, size: 13 };
      ws.addRow([]);
      const head = ws.addRow([
        t("table.place"), t("table.index"), t("table.name"), t("table.school"),
        ...round.judges.map((j) => t("table.judge", { slot: j.slot })),
        t("table.average"), t("table.outcome"),
      ]);
      head.font = { bold: true };
      for (const r of round.rows) {
        const outcome = !r.present ? t("outcome.absent") : r.winner ? t("outcome.winner") : r.advances ? t("outcome.advances") : "";
        const row = ws.addRow([r.place, r.indexNumber, r.name, r.school, ...r.judgeTotals, r.average, outcome]);
        const nCols = 4 + round.judges.length;
        row.getCell(nCols + 1).numFmt = "0.00";
        for (let i = 0; i < round.judges.length; i++) row.getCell(5 + i).numFmt = "0.00";
      }
      ws.getColumn(1).width = 8;
      ws.getColumn(2).width = 14;
      ws.getColumn(3).width = 28;
      ws.getColumn(4).width = 28;
      ws.views = [{ state: "frozen", ySplit: 3 }];
    }
  }
  if (wb.worksheets.length === 0) wb.addWorksheet(t("export.empty"));

  const buf = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="results-${edition.year}${competitionId ? "-" + competitionId.slice(-6) : ""}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
