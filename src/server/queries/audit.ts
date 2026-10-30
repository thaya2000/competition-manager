import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export const AUDIT_PAGE_SIZE = 25;

export type AuditFilters = {
  actor?: string; action?: string; entity?: string; from?: string; to?: string; edition?: string; page?: number;
};

const parseDay = (s: string | undefined, endOfDay: boolean) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const d = new Date(`${s}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

export function buildAuditWhere(f: AuditFilters): Prisma.AuditLogWhereInput {
  const and: Prisma.AuditLogWhereInput[] = [];
  const actor = f.actor?.trim();
  if (actor) and.push({ OR: [{ actorName: { contains: actor, mode: "insensitive" } }, { actorId: actor }] });
  const action = f.action?.trim();
  if (action) and.push({ action: { contains: action, mode: "insensitive" } });
  const entity = f.entity?.trim();
  if (entity) and.push({ OR: [{ entityType: { contains: entity, mode: "insensitive" } }, { entityId: entity }] });
  const from = parseDay(f.from, false);
  const to = parseDay(f.to, true);
  if (from || to) and.push({ at: { ...(from && { gte: from }), ...(to && { lte: to }) } });
  if (f.edition) and.push({ editionId: f.edition });
  return and.length ? { AND: and } : {};
}

export async function listAudit(f: AuditFilters) {
  const where = buildAuditWhere(f);
  const page = Math.max(1, Math.floor(f.page ?? 1) || 1);
  const [total, rows] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({ where, orderBy: { at: "desc" }, skip: (page - 1) * AUDIT_PAGE_SIZE, take: AUDIT_PAGE_SIZE }),
  ]);
  return { total, page, pageSize: AUDIT_PAGE_SIZE, pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)), rows };
}

export async function auditEditions() {
  return db.edition.findMany({ select: { id: true, year: true, name: true }, orderBy: { year: "desc" } });
}
