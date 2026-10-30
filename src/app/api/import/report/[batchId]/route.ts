import ExcelJS from "exceljs";
import { getTranslations } from "next-intl/server";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { currentEdition } from "@/lib/edition";
import type { BatchReport } from "@/server/services/importer";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ batchId: string }> }) {
  try {
    await requireCan("registration.write");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const { batchId } = await ctx.params;
  const edition = await currentEdition();
  const batch = edition ? await db.importBatch.findFirst({ where: { id: batchId, editionId: edition.id } }) : null;
  if (!batch) return new Response("Not found", { status: 404 });

  const t = await getTranslations("import");
  const report = (batch.report as BatchReport | null) ?? { rows: [] };
  const wb = new ExcelJS.Workbook();

  const sum = wb.addWorksheet(t("report.sheetSummary"));
  sum.columns = [{ width: 32 }, { width: 40 }];
  const count = (o: string) => report.rows.filter((r) => r.outcome === o).length;
  const lines: [string, string | number][] = [
    [t("report.file"), batch.fileName],
    [t("report.date"), batch.createdAt.toISOString().slice(0, 16).replace("T", " ")],
    [t("report.totalRows"), batch.rowCount],
    [t("report.outcome.CREATED"), count("CREATED")],
    [t("report.outcome.LINKED"), count("LINKED")],
    [t("report.outcome.SKIPPED"), count("SKIPPED")],
    [t("report.outcome.ERROR"), count("ERROR")],
  ];
  lines.forEach((l) => sum.addRow(l));
  sum.getColumn(1).font = { bold: true };

  const ws = wb.addWorksheet(t("report.sheetRows"), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: t("report.col.row"), width: 8 },
    { header: t("report.col.name"), width: 30 },
    { header: t("report.col.outcome"), width: 22 },
    { header: t("report.col.indexNumber"), width: 16 },
    { header: t("report.col.personCode"), width: 14 },
    { header: t("report.col.reason"), width: 44 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const r of [...report.rows].sort((a, b) => a.index - b.index)) {
    ws.addRow([
      r.index,
      r.name,
      t(`report.outcome.${r.outcome}`),
      r.indexNumber ?? "",
      r.personCode ?? "",
      r.reason ? t(`report.reasons.${r.reason}`) : "",
    ]);
  }

  const buf = await wb.xlsx.writeBuffer();
  const safe = batch.fileName.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60) || "import";
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safe}-report.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
