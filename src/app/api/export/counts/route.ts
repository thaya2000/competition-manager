import ExcelJS from "exceljs";
import { getLocale, getTranslations } from "next-intl/server";
import { requireCan } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { getCountsMatrix } from "@/server/queries/planning";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireCan("planning.manage");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const edition = await currentEdition();
  if (!edition) return new Response("No edition", { status: 404 });
  const [locale, t] = await Promise.all([getLocale(), getTranslations("planning")]);
  const m = await getCountsMatrix(edition, locale);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(t("counts.sheet"));
  ws.addRow([t("counts.category"), ...m.columns.map((c) => c.name), t("counts.total")]);
  for (const r of m.rows) {
    ws.addRow([r.name, ...m.columns.map((c) => r.cells[c.code]?.count ?? null), r.total]);
  }
  ws.addRow([t("counts.total"), ...m.columns.map((c) => m.colTotals[c.code] ?? 0), m.grandTotal]);
  ws.getRow(1).font = { bold: true };
  ws.getRow(ws.rowCount).font = { bold: true };
  ws.getColumn(1).width = 28;
  ws.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
  ws.columns.forEach((c, i) => {
    if (i > 0) c.width = 16;
  });

  const buf = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="counts-${edition.year}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
