import ExcelJS from "exceljs";
import { IMPORT_FIELDS, REQUIRED_FIELDS } from "@/domain/import";
import { requireCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { currentEdition } from "@/lib/edition";
import en from "../../../../../messages/en/import.json";
import ta from "../../../../../messages/ta/import.json";

export const dynamic = "force-dynamic";

/** Template with bilingual headers (English line, Tamil line) plus a reference sheet from the database. */
export async function GET() {
  try {
    await requireCan("registration.write");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const edition = await currentEdition();
  const categories = edition
    ? await db.ageCategory.findMany({
        where: { editionId: edition.id },
        orderBy: { sortOrder: "asc" },
        include: { competitions: { orderBy: { sortOrder: "asc" } } },
      })
    : [];

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(en.template.sheetParticipants, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = IMPORT_FIELDS.map((f) => ({
    key: f,
    header: `${en.fields[f]}${REQUIRED_FIELDS.includes(f) ? " *" : ""}\n${ta.fields[f]}${REQUIRED_FIELDS.includes(f) ? " *" : ""}`,
    width: f === "competitions" || f === "address" ? 30 : 22,
  }));
  const head = ws.getRow(1);
  head.height = 36;
  head.eachCell((c) => {
    c.font = { bold: true };
    c.alignment = { wrapText: true, vertical: "middle" };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0FE" } };
  });
  ws.getColumn("dateOfBirth").numFmt = "@";
  ws.getColumn("phone").numFmt = "@";

  const ref = wb.addWorksheet(en.template.sheetReference);
  ref.columns = [
    { header: "Category code / பிரிவு குறியீடு", width: 20 },
    { header: "Category / பிரிவு", width: 30 },
    { header: "Competition code / போட்டி குறியீடு", width: 24 },
    { header: "Competition / போட்டி", width: 36 },
  ];
  ref.getRow(1).font = { bold: true };
  for (const c of categories) {
    for (const p of c.competitions) {
      ref.addRow([c.code, [c.name, c.nameTa].filter(Boolean).join(" / "), p.code, [p.name, p.nameTa].filter(Boolean).join(" / ")]);
    }
  }
  const notes = wb.addWorksheet(en.template.sheetNotes);
  notes.getColumn(1).width = 100;
  for (const line of [...en.template.notes, "", ...ta.template.notes]) notes.addRow([line]);

  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="import-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
