import { findDuplicates, type PersonLike } from "../duplicates";
import type { Candidate, ImportRowResult, NormalizedRow, RowDecision } from "./types";

export interface KnownPerson extends PersonLike {
  school?: string;
}

const fullName = (v: { firstName: string; lastName: string }) => `${v.firstName} ${v.lastName}`;

function candidatesFrom(
  values: NormalizedRow,
  people: KnownPerson[],
  ref: (p: KnownPerson) => Candidate["ref"],
): Candidate[] {
  const { exact, likely } = findDuplicates(
    { firstName: values.firstName, lastName: values.lastName, dateOfBirth: values.dateOfBirth, phone: values.phone },
    people,
  );
  const toC = (p: KnownPerson, strength: Candidate["strength"]): Candidate => ({
    ref: ref(p),
    name: fullName(p),
    dateOfBirth: p.dateOfBirth,
    school: p.school,
    strength,
  });
  return [...exact.map((p) => toC(p, "exact")), ...likely.map((p) => toC(p, "likely"))];
}

/** Candidates among people already in the database (exact first). */
export function matchPeople(values: NormalizedRow, people: KnownPerson[]): Candidate[] {
  return candidatesFrom(values, people, (p) => ({ kind: "person", personId: p.id }));
}

export function statusFromCandidates(c: Candidate[]): "NEW" | "MATCHED" | "DUPLICATE" {
  if (c.some((x) => x.strength === "exact")) return "MATCHED";
  return c.length > 0 ? "DUPLICATE" : "NEW";
}

/**
 * Recomputes candidates that point at earlier rows of the same file. Rows already
 * matched to a database person are left alone. Pure; rows must be sorted by index.
 */
export function markInFileDuplicates(rows: ImportRowResult[]): ImportRowResult[] {
  const earlier: KnownPerson[] = [];
  return rows.map((r) => {
    if (r.status === "ERROR" || !r.values) return r;
    const personCands = r.candidates.filter((c) => c.ref.kind === "person");
    let next: ImportRowResult = { ...r, candidates: personCands, status: statusFromCandidates(personCands) };
    if (next.status !== "MATCHED") {
      const rowCands = candidatesFrom(r.values, earlier, (p) => ({ kind: "row", rowIndex: Number(p.id) }));
      const cands = [...personCands, ...rowCands];
      next = { ...next, candidates: cands, status: statusFromCandidates(cands) };
    }
    earlier.push({
      id: String(r.index),
      firstName: r.values.firstName,
      lastName: r.values.lastName,
      dateOfBirth: r.values.dateOfBirth,
      phone: r.values.phone,
      school: r.values.school,
    });
    return next;
  });
}

/** Default decision per row, or null when the user must choose (or the row is skipped). */
export function defaultDecision(r: ImportRowResult): RowDecision | null {
  if (r.status === "NEW") return { kind: "new" };
  if (r.status === "MATCHED") return r.candidates.find((x) => x.strength === "exact")?.ref ?? null;
  return null;
}

const sameRef = (a: RowDecision, b: RowDecision) =>
  a.kind === b.kind &&
  (a.kind === "new" ||
    (a.kind === "person" && b.kind === "person" && a.personId === b.personId) ||
    (a.kind === "row" && b.kind === "row" && a.rowIndex === b.rowIndex));

/** Keeps earlier choices that are still valid for the (re-)matched rows and fills in defaults. */
export function reconcileDecisions(
  rows: ImportRowResult[],
  prev: Record<number, RowDecision>,
): Record<number, RowDecision> {
  const out: Record<number, RowDecision> = {};
  for (const r of rows) {
    if (r.status === "ERROR") continue;
    const p = prev[r.index];
    const valid = p && (p.kind === "new" || r.candidates.some((c) => sameRef(c.ref, p)));
    const d = valid ? p : defaultDecision(r);
    if (d) out[r.index] = d;
  }
  return out;
}

export interface ImportSummary {
  total: number;
  createPeople: number;
  linkPeople: number;
  alreadyRegistered: number;
  errors: number;
  undecided: number;
}

export function summarizeImport(rows: ImportRowResult[], decisions: Record<number, RowDecision>): ImportSummary {
  const s: ImportSummary = { total: rows.length, createPeople: 0, linkPeople: 0, alreadyRegistered: 0, errors: 0, undecided: 0 };
  for (const r of rows) {
    if (r.status === "ERROR") {
      s.errors++;
      continue;
    }
    const d = decisions[r.index];
    if (!d) s.undecided++;
    else if (d.kind === "new") s.createPeople++;
    else if (r.alreadyRegistered && d.kind === "person") s.alreadyRegistered++;
    else s.linkPeople++;
  }
  return s;
}
