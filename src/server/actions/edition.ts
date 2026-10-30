"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { getStorage } from "@/lib/storage";
import { imageMatches } from "@/lib/storage/sniff";
import { cloneOptionsSchema, editionBasicsSchema, fieldErrors, type ActionResult, type CloneOptions } from "@/components/setup/schemas";
import { canTransition } from "@/components/setup/status";

const LOGO_TYPES = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
  ["image/svg+xml", "svg"],
]);
const LOGO_MAX = 2 * 1024 * 1024;

const raw = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));

async function storeLogo(fd: FormData): Promise<{ url?: string; error?: string }> {
  const f = fd.get("logo");
  if (!(f instanceof File) || f.size === 0) return {};
  const ext = LOGO_TYPES.get(f.type);
  if (!ext) return { error: "logoType" };
  if (f.size > LOGO_MAX) return { error: "logoSize" };
  const bytes = Buffer.from(await f.arrayBuffer());
  if (!imageMatches(bytes, f.type)) return { error: "logoType" };
  const { url } = await getStorage().put("logos", `logo.${ext}`, bytes, f.type);
  return { url };
}

export async function createEdition(fd: FormData): Promise<ActionResult<{ id: string }>> {
  const user = await requireCan("setup.manage");
  const parsed = editionBasicsSchema.safeParse(raw(fd));
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  if (await db.edition.findUnique({ where: { year: parsed.data.year } })) {
    return { ok: false, error: "invalid", fieldErrors: { year: "yearTaken" } };
  }
  const logo = await storeLogo(fd);
  if (logo.error) return { ok: false, error: "invalid", fieldErrors: { logo: logo.error } };

  const edition = await db.$transaction(async (tx) => {
    const e = await tx.edition.create({ data: { ...parsed.data, logoUrl: logo.url } });
    await writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "edition.create", entityType: "Edition", entityId: e.id, editionId: e.id, after: e });
    return e;
  });
  revalidatePath("/", "layout");
  return { ok: true, id: edition.id };
}

export async function updateEdition(id: string, fd: FormData): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const parsed = editionBasicsSchema.safeParse(raw(fd));
  if (!parsed.success) return { ok: false, error: "invalid", fieldErrors: fieldErrors(parsed.error) };
  const clash = await db.edition.findFirst({ where: { year: parsed.data.year, id: { not: id } } });
  if (clash) return { ok: false, error: "invalid", fieldErrors: { year: "yearTaken" } };
  const logo = await storeLogo(fd);
  if (logo.error) return { ok: false, error: "invalid", fieldErrors: { logo: logo.error } };
  const removeLogo = fd.get("removeLogo") === "1";

  const found = await db.$transaction(async (tx) => {
    const before = await tx.edition.findUnique({ where: { id } });
    if (!before) return false;
    const after = await tx.edition.update({
      where: { id },
      data: { ...parsed.data, ...(logo.url ? { logoUrl: logo.url } : removeLogo ? { logoUrl: null } : {}) },
    });
    await writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "edition.update", entityType: "Edition", entityId: id, editionId: id, before, after });
    return true;
  });
  if (!found) return { ok: false, error: "notFound" };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setEditionStatus(id: string, to: string): Promise<ActionResult> {
  const user = await requireCan("setup.manage");
  const status = z.enum(["DRAFT", "REGISTRATION", "PLANNING", "COMPETING", "RESULTS", "ARCHIVED"]).safeParse(to);
  if (!status.success) return { ok: false, error: "invalid" };
  const result = await db.$transaction(async (tx) => {
    const before = await tx.edition.findUnique({ where: { id } });
    if (!before) return "notFound";
    if (!canTransition(before.status, status.data)) return "badTransition";
    await tx.edition.update({ where: { id }, data: { status: status.data } });
    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: "edition.status",
      entityType: "Edition",
      entityId: id,
      editionId: id,
      before: { status: before.status },
      after: { status: status.data },
    });
    return "ok";
  });
  if (result !== "ok") return { ok: false, error: result };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Copies configuration (never people or entries) from one edition into another, in one transaction. */
export async function cloneIntoEdition(targetId: string, sourceId: string, options: CloneOptions): Promise<ActionResult<{ copied: Record<string, number> }>> {
  const user = await requireCan("setup.manage");
  const parsedOpts = cloneOptionsSchema.safeParse(options);
  if (!parsedOpts.success || targetId === sourceId) return { ok: false, error: "invalid" };
  // Competitions need their categories and schemes.
  const o = { ...parsedOpts.data };
  if (o.competitions) {
    o.categories = true;
    o.schemes = true;
  }

  const result = await db.$transaction(async (tx) => {
    const [target, source] = await Promise.all([tx.edition.findUnique({ where: { id: targetId } }), tx.edition.findUnique({ where: { id: sourceId } })]);
    if (!target || !source) return { error: "notFound" } as const;

    const [hasCats, hasSchemes, hasRooms, hasTpl] = await Promise.all([
      o.categories ? tx.ageCategory.count({ where: { editionId: targetId } }) : 0,
      o.schemes ? tx.markingScheme.count({ where: { editionId: targetId } }) : 0,
      o.rooms ? tx.room.count({ where: { editionId: targetId } }) : 0,
      o.templates ? tx.certificateTemplate.count({ where: { editionId: targetId } }) : 0,
    ]);
    if (hasCats || hasSchemes || hasRooms || hasTpl) return { error: "targetNotEmpty" } as const;

    const copied = { categories: 0, schemes: 0, competitions: 0, rooms: 0, templates: 0 };
    const catMap = new Map<string, string>();
    const schemeMap = new Map<string, string>();

    if (o.categories) {
      const cats = await tx.ageCategory.findMany({ where: { editionId: sourceId }, orderBy: { sortOrder: "asc" } });
      for (const c of cats) {
        const n = await tx.ageCategory.create({ data: { editionId: targetId, code: c.code, name: c.name, nameTa: c.nameTa, description: c.description, sortOrder: c.sortOrder } });
        catMap.set(c.id, n.id);
      }
      copied.categories = cats.length;
    }
    if (o.schemes) {
      const schemes = await tx.markingScheme.findMany({ where: { editionId: sourceId }, include: { criteria: { orderBy: { sortOrder: "asc" } } } });
      for (const s of schemes) {
        const n = await tx.markingScheme.create({
          data: {
            editionId: targetId,
            name: s.name,
            nameTa: s.nameTa,
            criteria: { create: s.criteria.map((c) => ({ name: c.name, nameTa: c.nameTa, description: c.description, maxMarks: c.maxMarks, step: c.step, sortOrder: c.sortOrder })) },
          },
        });
        schemeMap.set(s.id, n.id);
      }
      copied.schemes = schemes.length;
    }
    if (o.competitions) {
      const comps = await tx.competition.findMany({ where: { ageCategory: { editionId: sourceId } }, orderBy: { sortOrder: "asc" } });
      for (const c of comps) {
        const catId = catMap.get(c.ageCategoryId);
        const schemeId = schemeMap.get(c.markingSchemeId);
        if (!catId || !schemeId) continue;
        // Format and advancement depend on this year's counts, so they start undecided.
        await tx.competition.create({
          data: { ageCategoryId: catId, code: c.code, name: c.name, nameTa: c.nameTa, description: c.description, markingSchemeId: schemeId, winnerPlaces: c.winnerPlaces, defaultJudges: c.defaultJudges, sortOrder: c.sortOrder },
        });
        copied.competitions++;
      }
    }
    if (o.rooms) {
      const rooms = await tx.room.findMany({ where: { editionId: sourceId } });
      await tx.room.createMany({ data: rooms.map((r) => ({ editionId: targetId, name: r.name, building: r.building, capacity: r.capacity, notes: r.notes })) });
      copied.rooms = rooms.length;
    }
    if (o.templates) {
      const tpls = await tx.certificateTemplate.findMany({ where: { editionId: sourceId } });
      await tx.certificateTemplate.createMany({
        data: tpls.map((t) => ({ editionId: targetId, kind: t.kind, locale: t.locale, name: t.name, pageSize: t.pageSize, orientation: t.orientation, backgroundUrl: t.backgroundUrl, html: t.html, css: t.css, isDefault: t.isDefault })),
      });
      copied.templates = tpls.length;
    }

    await writeAudit(tx, {
      actor: { type: "user", id: user.id, name: user.name },
      action: "edition.clone",
      entityType: "Edition",
      entityId: targetId,
      editionId: targetId,
      after: { sourceId, sourceYear: source.year, options: o, copied },
    });
    return { copied } as const;
  });

  if (result.error) return { ok: false, error: result.error };
  revalidatePath("/", "layout");
  return { ok: true, copied: result.copied ?? {} };
}
