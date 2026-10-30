import ExcelJS from "exceljs";
import { requireCan } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { exportEntries, parseEntryFilters } from "@/server/queries/entries";

export const dynamic = "force-dynamic";

const HEADERS = ["Index number", "Person code", "First name", "Last name", "First name (Tamil)", "Last name (Tamil)", "Category", "School", "Grade", "Competitions", "Status", "Source", "Phone"];

function csvCell(v: string) {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Staff only. DOB is deliberately not exported; phone is included for staff contact lists. */
export async function GET(req: Request) {
  try {
    await requireCan("registration.write");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const edition = await currentEdition();
  if (!edition) return new Response("No edition", { status: 404 });

  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const filters = parseEntryFilters(Object.fromEntries(url.searchParams));
  const entries = await exportEntries(edition.id, filters);

  const rows = entries.map((e) => [
    e.indexNumber,
    e.person.personCode,
    e.person.firstName,
    e.person.lastName,
    e.person.firstNameTa ?? "",
    e.person.lastNameTa ?? "",
    e.ageCategory.code,
    e.school,
    e.grade,
    e.participations.map((p) => p.competition.name).join("; "),
    e.status,
    e.source,
    e.person.phone ?? "",
  ]);
  const base = `entries-${edition.year}`;

  if (format === "csv") {
    // BOM so Excel reads Tamil text as UTF-8.
    const body = "﻿" + [HEADERS, ...rows].map((r) => r.map((c) => csvCell(String(c))).join(",")).join("\r\n");
    return new Response(body, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.csv"` },
    });
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Entries");
  ws.addRow(HEADERS).font = { bold: true };
  rows.forEach((r) => ws.addRow(r));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.columns.forEach((c) => (c.width = 18));
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${base}.xlsx"`,
    },
  });
}
