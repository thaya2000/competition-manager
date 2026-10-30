import type { Prisma, CertificateKind } from "@prisma/client";
import { db } from "@/lib/db";

export type Scope = { type: "all" } | { type: "category"; id: string } | { type: "competition"; id: string };

export type CandidateFilter = {
  editionId: string;
  kind: CertificateKind;
  scope: Scope;
  onlyUnprinted: boolean;
  includeAbsent: boolean;
  participationIds?: string[];
};

export type Candidate = {
  participationId: string;
  entryId: string;
  place: number | null;
  entryLocale: string;
};

/** Winner certs: approved Awards only. Participation certs: present participants unless includeAbsent. */
export async function findCandidates(f: CandidateFilter): Promise<Candidate[]> {
  const and: Prisma.ParticipationWhereInput[] = [
    { withdrawn: false },
    { entry: { editionId: f.editionId, status: "REGISTERED" } },
  ];
  if (f.scope.type === "category") and.push({ competition: { ageCategoryId: f.scope.id } });
  if (f.scope.type === "competition") and.push({ competitionId: f.scope.id });
  if (f.participationIds) and.push({ id: { in: f.participationIds } });
  if (f.kind === "WINNER") and.push({ award: { isNot: null } });
  else if (!f.includeAbsent) and.push({ seats: { some: { attendance: "PRESENT" } } });
  if (f.onlyUnprinted) and.push({ certificates: { none: { kind: f.kind, printCount: { gt: 0 } } } });

  const rows = await db.participation.findMany({
    where: { AND: and },
    select: { id: true, entryId: true, award: { select: { place: true } }, entry: { select: { certificateLocale: true } } },
    orderBy: [{ competition: { ageCategory: { sortOrder: "asc" } } }, { competition: { sortOrder: "asc" } }, { entry: { indexNumber: "asc" } }],
  });
  return rows.map((r) => ({ participationId: r.id, entryId: r.entryId, place: r.award?.place ?? null, entryLocale: r.entry.certificateLocale }));
}

export async function getScopeOptions(editionId: string) {
  const [categories, edition] = await Promise.all([
    db.ageCategory.findMany({
      where: { editionId },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, nameTa: true, competitions: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true, nameTa: true } } },
    }),
    db.edition.findUnique({ where: { id: editionId }, select: { participationCertsForAbsent: true } }),
  ]);
  return { categories, includeAbsent: edition?.participationCertsForAbsent ?? false };
}

export async function listBatches(editionId: string) {
  const batches = await db.certificateBatch.findMany({
    where: { editionId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { certificates: { select: { printCount: true } } },
  });
  const ids = batches.map((b) => b.id);
  const logs = ids.length
    ? await db.auditLog.findMany({
        where: { entityType: "CertificateBatch", entityId: { in: ids }, action: { in: ["certificate.batch.print", "certificate.batch.create"] } },
        orderBy: { at: "desc" },
        select: { entityId: true, at: true, actorName: true, action: true },
      })
    : [];
  return batches.map((b) => {
    const counts = b.certificates.map((c) => c.printCount);
    return {
      id: b.id,
      label: b.label,
      kind: b.kind,
      count: b.count,
      createdAt: b.createdAt,
      printed: counts.length > 0 && counts.every((n) => n > 0),
      printRuns: counts.length ? Math.max(...counts) : 0,
      log: logs.filter((l) => l.entityId === b.id).map((l) => ({ at: l.at, actor: l.actorName ?? "-", action: l.action })),
    };
  });
}

export async function listTemplates(editionId: string) {
  return db.certificateTemplate.findMany({
    where: { editionId },
    orderBy: [{ kind: "asc" }, { locale: "asc" }, { name: "asc" }],
    include: { _count: { select: { certificates: true } } },
  });
}

export async function getTemplate(id: string, editionId: string) {
  return db.certificateTemplate.findFirst({ where: { id, editionId } });
}

export async function getVerification(code: string) {
  return db.certificate.findUnique({
    where: { verifyCode: code },
    select: {
      serial: true,
      kind: true,
      place: true,
      entry: {
        select: {
          person: { select: { firstName: true, lastName: true, firstNameTa: true, lastNameTa: true } },
          ageCategory: { select: { name: true, nameTa: true } },
          edition: { select: { year: true, name: true, nameTa: true } },
        },
      },
      participation: { select: { competition: { select: { name: true, nameTa: true } } } },
    },
  });
}
