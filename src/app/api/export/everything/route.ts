import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/auth/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

/** Excel cell-safe value: Decimal/Date/JSON flattened, long text clipped to Excel's 32767 limit. */
function cell(v: unknown): ExcelJS.CellValue {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "object") {
    const o = v as { toNumber?: () => number };
    if (typeof o.toNumber === "function") return o.toNumber(); // Prisma Decimal
    return JSON.stringify(v).slice(0, 32000);
  }
  if (typeof v === "string") return v.slice(0, 32000);
  return v as ExcelJS.CellValue;
}

function addSheet(wb: ExcelJS.Workbook, name: string, rows: Row[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  const cols = rows.length ? Object.keys(rows[0]) : ["(empty)"];
  ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.min(40, Math.max(12, c.length + 4)) }));
  ws.getRow(1).font = { bold: true };
  for (const r of rows) ws.addRow(Object.fromEntries(cols.map((c) => [c, cell(r[c])])));
}

/** Drop secret columns that must never leave the database. */
const strip = <T extends Row>(rows: T[], keys: string[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k))));

export async function GET(req: Request) {
  let user;
  try {
    user = await requireCan("users.manage"); // admin only
  } catch (e) {
    if (e instanceof ForbiddenError) return new NextResponse("Forbidden", { status: 403 });
    throw e;
  }
  const id = new URL(req.url).searchParams.get("edition");
  const edition = id ? await db.edition.findUnique({ where: { id } }) : await db.edition.findFirst({ where: { status: { not: "ARCHIVED" } }, orderBy: { year: "desc" } });
  if (!edition) return new NextResponse("No edition", { status: 404 });
  const editionId = edition.id;

  const inEdition = { editionId };
  const viaEntry = { entry: { editionId } };
  const viaRound = { round: { competition: { ageCategory: { editionId } } } };

  const [
    editionRow, categories, competitions, schemes, criteria, entries, participations, people, imports, rooms, rounds, seats,
    judges, assignments, sheets, marks, results, awards, templates, batches, certificates, counters, audit,
  ] = await Promise.all([
    db.edition.findMany({ where: { id: editionId } }),
    db.ageCategory.findMany({ where: inEdition }),
    db.competition.findMany({ where: { ageCategory: { editionId } } }),
    db.markingScheme.findMany({ where: inEdition }),
    db.criterion.findMany({ where: { scheme: { editionId } } }),
    db.entry.findMany({ where: inEdition }),
    db.participation.findMany({ where: viaEntry }),
    db.person.findMany({ where: { entries: { some: inEdition } } }),
    db.importBatch.findMany({ where: inEdition }),
    db.room.findMany({ where: inEdition }),
    db.round.findMany({ where: { competition: { ageCategory: { editionId } } } }),
    db.roundSeat.findMany({ where: viaRound }),
    db.judge.findMany({ where: inEdition }),
    db.judgeAssignment.findMany({ where: viaRound }),
    db.markSheet.findMany({ where: viaRound }),
    db.mark.findMany({ where: { sheet: viaRound } }),
    db.roundResult.findMany({ where: { seat: viaRound } }),
    db.award.findMany({ where: { participation: viaEntry } }),
    db.certificateTemplate.findMany({ where: inEdition }),
    db.certificateBatch.findMany({ where: inEdition }),
    db.certificate.findMany({ where: viaEntry }),
    db.indexCounter.findMany({ where: inEdition }),
    db.auditLog.findMany({ where: inEdition, orderBy: { at: "asc" } }),
  ]);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Competition Manager";
  wb.created = new Date();
  const sheetsToAdd: [string, Row[]][] = [
    ["Edition", editionRow], ["AgeCategories", categories], ["Competitions", competitions], ["MarkingSchemes", schemes], ["Criteria", criteria],
    ["People", people], ["Entries", entries], ["Participations", participations], ["ImportBatches", imports],
    ["Rooms", rooms], ["Rounds", rounds], ["RoundSeats", seats], ["Judges", judges], ["JudgeAssignments", assignments],
    ["MarkSheets", sheets], ["Marks", marks], ["RoundResults", results], ["Awards", awards],
    ["CertificateTemplates", templates], ["CertificateBatches", batches], ["Certificates", certificates], ["IndexCounters", counters], ["AuditLog", audit],
  ];
  for (const [name, rows] of sheetsToAdd) addSheet(wb, name, strip(rows as Row[], ["passwordHash", "codeHash", "linkTokenHash"]));

  await writeAudit(db, {
    actor: { type: "user", id: user.id, name: user.name }, action: "export.everything", entityType: "Edition", entityId: editionId, editionId,
    after: { tables: sheetsToAdd.length, rows: sheetsToAdd.reduce((n, [, r]) => n + r.length, 0) },
  });

  const buf = await wb.xlsx.writeBuffer();
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="competition-${edition.year}-export-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
