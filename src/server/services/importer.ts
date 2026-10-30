import { Prisma } from "@prisma/client";
import { normalizeName } from "@/domain";
import {
  markInFileDuplicates,
  matchPeople,
  statusFromCandidates,
  validateRow,
  type ImportRowResult,
  type KnownPerson,
  type NormalizedRow,
  type RawRow,
  type RowDecision,
} from "@/domain/import";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { registerEntry } from "./registrationCore";

type Tx = Prisma.TransactionClient;

export const CHUNK_SIZE = 200;

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

export async function loadLookups(editionId: string) {
  const categories = await db.ageCategory.findMany({
    where: { editionId },
    select: { id: true, code: true, name: true, nameTa: true },
  });
  const competitions = await db.competition.findMany({
    where: { ageCategory: { editionId } },
    select: { id: true, ageCategoryId: true, code: true, name: true, nameTa: true },
  });
  return { categories, competitions };
}

/** Validates rows and matches them against existing people. In-file duplicates are the caller's job (markInFileDuplicates). */
export async function previewRows(editionId: string, rows: { index: number; raw: RawRow }[]): Promise<ImportRowResult[]> {
  const lookups = await loadLookups(editionId);
  const validated = rows.map((r) => ({ ...r, ...validateRow(r.raw, lookups) }));

  const ok = validated.filter((v) => v.values);
  const dobs = [...new Set(ok.map((v) => new Date(`${v.values!.dateOfBirth}T00:00:00Z`).getTime()))].map((t) => new Date(t));
  const phones = [...new Set(ok.map((v) => v.values!.phone).filter(Boolean))];
  const lasts = [...new Set(ok.map((v) => normalizeName(v.values!.lastName)))];
  const people = ok.length
    ? await db.person.findMany({
        where: { OR: [{ dateOfBirth: { in: dobs } }, { lastNameNorm: { in: lasts } }, ...(phones.length ? [{ phone: { in: phones } }] : [])] },
        select: {
          id: true, firstName: true, lastName: true, dateOfBirth: true, phone: true,
          entries: { select: { editionId: true, school: true }, orderBy: { createdAt: "desc" } },
        },
      })
    : [];
  const known: (KnownPerson & { registered: boolean })[] = people.map((p) => ({
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    dateOfBirth: isoDate(p.dateOfBirth),
    phone: p.phone,
    school: p.entries[0]?.school,
    registered: p.entries.some((e) => e.editionId === editionId),
  }));
  const registeredIds = new Set(known.filter((k) => k.registered).map((k) => k.id));

  return validated.map((v): ImportRowResult => {
    if (!v.values) return { index: v.index, raw: v.raw, status: "ERROR", issues: v.issues, values: null, candidates: [], alreadyRegistered: false };
    const candidates = matchPeople(v.values, known);
    const status = statusFromCandidates(candidates);
    const exact = candidates.find((c) => c.strength === "exact");
    const alreadyRegistered = !!exact && exact.ref.kind === "person" && registeredIds.has(exact.ref.personId);
    return { index: v.index, raw: v.raw, status, issues: [], values: v.values, candidates, alreadyRegistered };
  });
}

/** Convenience for tests and scripts: validate a whole file in one go. */
export async function previewAll(editionId: string, rows: { index: number; raw: RawRow }[]) {
  const out: ImportRowResult[] = [];
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) out.push(...(await previewRows(editionId, rows.slice(i, i + CHUNK_SIZE))));
  return markInFileDuplicates(out);
}

// ───────────── Batch lifecycle ─────────────

export type ReportRow = {
  index: number;
  name: string;
  outcome: "CREATED" | "LINKED" | "SKIPPED" | "ERROR";
  /** Machine-readable reason (i18n key under import.report.reasons) */
  reason?: string;
  indexNumber?: string;
  personCode?: string;
  /** Lets a resumed run resolve "same as row N" decisions. */
  personId?: string;
};

export type BatchReport = {
  fileHash: string;
  status: "RUNNING" | "DONE";
  rows: ReportRow[];
  finishedAt?: string;
};

export async function findBatchByHash(editionId: string, fileHash: string) {
  return db.importBatch.findFirst({
    where: { editionId, report: { path: ["fileHash"], equals: fileHash } },
    orderBy: { createdAt: "desc" },
  });
}

export async function startBatch(
  editionId: string,
  actor: { id: string; name: string },
  file: { fileName: string; fileHash: string; rowCount: number },
) {
  const existing = await findBatchByHash(editionId, file.fileHash);
  if (existing) {
    const report = existing.report as BatchReport | null;
    return { batchId: existing.id, existing: (report?.status ?? "RUNNING") as "RUNNING" | "DONE" };
  }
  const batch = await db.$transaction(async (tx) => {
    const b = await tx.importBatch.create({
      data: {
        editionId,
        fileName: file.fileName,
        rowCount: file.rowCount,
        createdById: actor.id,
        report: { fileHash: file.fileHash, status: "RUNNING", rows: [] } satisfies BatchReport,
      },
    });
    await writeAudit(tx, {
      actor: { type: "user", id: actor.id, name: actor.name },
      action: "import.start",
      entityType: "ImportBatch",
      entityId: b.id,
      editionId,
      after: { fileName: file.fileName, rowCount: file.rowCount, fileHash: file.fileHash },
    });
    return b;
  });
  return { batchId: batch.id, existing: null };
}

export type CommitRowInput = { index: number; raw: RawRow; decision: RowDecision };

const REASONS: Record<string, string> = {
  alreadyRegistered: "alreadyRegistered",
  edition: "edition",
  category: "category",
  competitions: "competitions",
  personNotFound: "personNotFound",
};

function personInputFor(v: NormalizedRow, existing: { firstName: string; lastName: string; firstNameTa: string | null; lastNameTa: string | null; dateOfBirth: Date; phone: string | null; guardianName: string | null; guardianPhone: string | null; address: string | null } | null) {
  // An existing person keeps their identity; import data only fills blanks.
  const pick = (incoming: string, current: string | null | undefined) => (current ? current : incoming || undefined);
  return {
    firstName: existing?.firstName ?? v.firstName,
    lastName: existing?.lastName ?? v.lastName,
    firstNameTa: pick(v.firstNameTa, existing?.firstNameTa),
    lastNameTa: pick(v.lastNameTa, existing?.lastNameTa),
    dateOfBirth: existing ? isoDate(existing.dateOfBirth) : v.dateOfBirth,
    phone: pick(v.phone, existing?.phone),
    guardianName: pick(v.guardianName, existing?.guardianName),
    guardianPhone: pick(v.guardianPhone, existing?.guardianPhone),
    address: pick(v.address, existing?.address),
  };
}

/**
 * Commits up to CHUNK_SIZE rows in one transaction and appends their outcomes to the batch report.
 * Rows are re-validated here; the client is never trusted. Re-running a chunk is safe: people who
 * already have an entry this edition are reported as skipped, never duplicated.
 */
export async function commitChunk(
  editionId: string,
  batchId: string,
  rows: CommitRowInput[],
  knownPersons: Record<number, string>,
  actor: { id: string; name: string },
) {
  const lookups = await loadLookups(editionId);
  return db.$transaction(
    async (tx: Tx) => {
      const batch = await tx.importBatch.findFirst({ where: { id: batchId, editionId } });
      if (!batch) return { ok: false as const, error: "batch" as const };
      const report = batch.report as BatchReport;
      const done = new Set(report.rows.map((r) => r.index));
      const personByRow: Record<number, string> = { ...knownPersons };
      for (const r of report.rows) if (r.personId) personByRow[r.index] = r.personId;
      const out: ReportRow[] = [];

      for (const row of rows) {
        const name = `${row.raw.firstName} ${row.raw.lastName}`.trim();
        if (done.has(row.index)) continue; // already committed in an earlier attempt
        const { values } = validateRow(row.raw, lookups);
        if (!values) {
          out.push({ index: row.index, name, outcome: "ERROR", reason: "invalid" });
          continue;
        }
        let personId: string | undefined;
        if (row.decision.kind === "person") personId = row.decision.personId;
        else if (row.decision.kind === "row") {
          personId = personByRow[row.decision.rowIndex];
          if (!personId) {
            out.push({ index: row.index, name, outcome: "SKIPPED", reason: "referenceMissing" });
            continue;
          }
        }
        const existing = personId ? await tx.person.findUnique({ where: { id: personId } }) : null;
        const res = await registerEntry(
          tx,
          {
            personId,
            person: personInputFor(values, existing),
            school: values.school,
            grade: values.grade,
            ageCategoryId: values.categoryId,
            competitionIds: values.competitionIds,
            certificateLocale: "en" as const,
            notes: undefined,
          },
          { editionId, actor, source: "IMPORT", importBatchId: batchId },
        );
        if (!res.ok) {
          const skipped = res.error === "alreadyRegistered";
          if (skipped && personId) personByRow[row.index] = personId;
          out.push({ index: row.index, name, outcome: skipped ? "SKIPPED" : "ERROR", reason: REASONS[res.error] ?? "failed", personId: skipped ? personId : undefined });
          continue;
        }
        personByRow[row.index] = res.personId;
        out.push({
          index: row.index,
          name,
          outcome: res.personCreated ? "CREATED" : "LINKED",
          indexNumber: res.indexNumber,
          personCode: res.personCode,
          personId: res.personId,
        });
      }

      const count = (o: ReportRow["outcome"][]) => out.filter((r) => o.includes(r.outcome)).length;
      await tx.importBatch.update({
        where: { id: batchId },
        data: {
          createdCount: { increment: count(["CREATED", "LINKED"]) },
          linkedCount: { increment: count(["LINKED"]) },
          skippedCount: { increment: count(["SKIPPED", "ERROR"]) },
          report: { ...report, rows: [...report.rows, ...out] } as unknown as Prisma.InputJsonValue,
        },
      });
      // Persons the client needs to resolve "same as row N" decisions in later chunks.
      return { ok: true as const, rows: out, persons: personByRow as Record<number, string> };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

export async function finishBatch(editionId: string, batchId: string, actor: { id: string; name: string }) {
  return db.$transaction(async (tx) => {
    const batch = await tx.importBatch.findFirst({ where: { id: batchId, editionId } });
    if (!batch) return null;
    const report = batch.report as BatchReport;
    if (report.status === "DONE") return batch;
    const next: BatchReport = { ...report, status: "DONE", finishedAt: new Date().toISOString() };
    const updated = await tx.importBatch.update({ where: { id: batchId }, data: { report: next as unknown as Prisma.InputJsonValue } });
    await writeAudit(tx, {
      actor: { type: "user", id: actor.id, name: actor.name },
      action: "import.complete",
      entityType: "ImportBatch",
      entityId: batchId,
      editionId,
      after: { rowCount: batch.rowCount, created: batch.createdCount, linked: batch.linkedCount, skipped: batch.skippedCount },
    });
    return updated;
  });
}
