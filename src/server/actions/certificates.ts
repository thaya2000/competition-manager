"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { getStorage } from "@/lib/storage";
import { imageMatches } from "@/lib/storage/sniff";
import { certificateDocument } from "@/components/certificates/document";
import { findCandidates, type Candidate } from "@/server/queries/certificates";
import { newVerifyCode, renderPreview } from "@/server/services/certificateRender";

const BATCH_SIZE = 50;

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });

const scopeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("all") }),
  z.object({ type: z.literal("category"), id: z.string().min(1) }),
  z.object({ type: z.literal("competition"), id: z.string().min(1) }),
]);
const genSchema = z.object({
  kind: z.enum(["WINNER", "PARTICIPATION"]),
  language: z.enum(["entry", "en", "ta"]),
  scope: scopeSchema,
  onlyUnprinted: z.boolean(),
});

const localeOf = (language: "entry" | "en" | "ta", c: Candidate): "en" | "ta" => (language === "entry" ? (c.entryLocale === "ta" ? "ta" : "en") : language);

async function pickTemplate(editionId: string, kind: "WINNER" | "PARTICIPATION", locale: string) {
  return db.certificateTemplate.findFirst({ where: { editionId, kind, locale }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
}

/** Eligible list + live preview of the first certificate. Read-only. */
export async function previewGeneration(input: z.infer<typeof genSchema>) {
  await requireCan("certificates.manage");
  const parsed = genSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const edition = await currentEdition();
  if (!edition) return fail("noEdition");
  const list = await findCandidates({ editionId: edition.id, ...parsed.data, includeAbsent: edition.participationCertsForAbsent });
  if (list.length === 0) return { ok: true as const, total: 0, document: null, spec: undefined, name: null, missingTemplate: false };
  const first = list[0];
  const locale = localeOf(parsed.data.language, first);
  const tpl = await pickTemplate(edition.id, parsed.data.kind, locale);
  if (!tpl) return { ok: true as const, total: list.length, document: null, spec: undefined, name: null, missingTemplate: true };
  const r = await renderPreview(first.participationId, parsed.data.kind, locale, tpl);
  if (!r) return fail("invalid");
  return {
    ok: true as const,
    total: list.length,
    document: certificateDocument({ bodies: [r.html], css: r.css, lang: locale, spec: r.spec }),
    spec: r.spec,
    name: r.name,
    missingTemplate: false,
  };
}

/** Step 1 of a run: the ids to generate, which the client sends back in chunks of BATCH_SIZE. */
export async function planGeneration(input: z.infer<typeof genSchema>) {
  await requireCan("certificates.manage");
  const parsed = genSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const edition = await currentEdition();
  if (!edition) return fail("noEdition");
  const list = await findCandidates({ editionId: edition.id, ...parsed.data, includeAbsent: edition.participationCertsForAbsent });
  return { ok: true as const, ids: list.map((c) => c.participationId), batchSize: BATCH_SIZE };
}

const chunkSchema = genSchema.extend({
  participationIds: z.array(z.string().min(1)).min(1).max(BATCH_SIZE),
  label: z.string().trim().max(80),
  part: z.number().int().min(1),
  parts: z.number().int().min(1),
});

/** Step 2: create one CertificateBatch (<= 50 certificates). Eligibility is re-checked server-side. */
export async function generateChunk(input: z.infer<typeof chunkSchema>) {
  const user = await requireCan("certificates.manage");
  const parsed = chunkSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const d = parsed.data;
  const edition = await currentEdition();
  if (!edition) return fail("noEdition");
  const list = await findCandidates({ editionId: edition.id, kind: d.kind, scope: { type: "all" }, onlyUnprinted: false, includeAbsent: edition.participationCertsForAbsent, participationIds: d.participationIds });
  if (list.length === 0) return fail("nothingEligible");

  const templates = new Map<string, string>();
  for (const loc of ["en", "ta"] as const) {
    const t = await pickTemplate(edition.id, d.kind, loc);
    if (t) templates.set(loc, t.id);
  }
  for (const c of list) if (!templates.get(localeOf(d.language, c))) return fail("missingTemplate");

  const year = edition.year;
  const letter = d.kind === "WINNER" ? "W" : "P";
  const prefix = `${year}-${letter}-`;
  const label = d.parts > 1 ? `${d.label} (${d.part}/${d.parts})` : d.label;

  const batch = await db.$transaction(async (tx) => {
    // serialise serial allocation per edition+kind
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${edition.id + letter}))`;
    const last = await tx.certificate.findFirst({ where: { serial: { startsWith: prefix } }, orderBy: { serial: "desc" }, select: { serial: true } });
    let seq = last ? parseInt(last.serial.slice(prefix.length), 10) || 0 : 0;

    const b = await tx.certificateBatch.create({ data: { editionId: edition.id, kind: d.kind, label: label || null, count: 0, createdById: user.id } });
    let count = 0;
    for (const c of list) {
      const locale = localeOf(d.language, c);
      const templateId = templates.get(locale)!;
      // reuse a not-yet-printed certificate (any language) rather than minting a duplicate serial
      const existing = await tx.certificate.findFirst({ where: { participationId: c.participationId, kind: d.kind, printCount: 0 }, orderBy: { createdAt: "asc" } });
      if (existing) {
        await tx.certificate.update({ where: { id: existing.id }, data: { batchId: b.id, templateId, locale, place: d.kind === "WINNER" ? c.place : null } });
      } else {
        seq += 1;
        await tx.certificate.create({
          data: { serial: `${prefix}${String(seq).padStart(5, "0")}`, verifyCode: newVerifyCode(), entryId: c.entryId, participationId: c.participationId, templateId, batchId: b.id, kind: d.kind, locale, place: d.kind === "WINNER" ? c.place : null },
        });
      }
      count += 1;
    }
    await tx.certificateBatch.update({ where: { id: b.id }, data: { count } });
    // batches emptied because their certificates moved into this one
    await tx.certificateBatch.deleteMany({ where: { editionId: edition.id, kind: d.kind, id: { not: b.id }, certificates: { none: {} } } });
    await writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "certificate.batch.create", entityType: "CertificateBatch", entityId: b.id, editionId: edition.id, after: { kind: d.kind, count, label } });
    return { id: b.id, count };
  });
  revalidatePath("/certificates");
  return { ok: true as const, batchId: batch.id, count: batch.count };
}

/** Print and reprint both land here; every call increments printCount and is audited. */
export async function markBatchPrinted(batchId: string) {
  const user = await requireCan("certificates.manage");
  const id = z.string().min(1).safeParse(batchId);
  if (!id.success) return fail("invalid");
  const result = await db.$transaction(async (tx) => {
    const b = await tx.certificateBatch.findUnique({ where: { id: id.data }, include: { certificates: { select: { printCount: true } } } });
    if (!b) return null;
    const runsBefore = b.certificates.length ? Math.max(...b.certificates.map((c) => c.printCount)) : 0;
    await tx.certificate.updateMany({ where: { batchId: b.id }, data: { printCount: { increment: 1 }, lastPrintedAt: new Date() } });
    await writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "certificate.batch.print", entityType: "CertificateBatch", entityId: b.id, editionId: b.editionId, before: { printRuns: runsBefore }, after: { printRuns: runsBefore + 1, reprint: runsBefore > 0 } });
    return { runs: runsBefore + 1 };
  });
  if (!result) return fail("notFound");
  revalidatePath("/certificates");
  return { ok: true as const, runs: result.runs };
}

// ───────────── Templates ─────────────

const templateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  html: z.string().min(1).max(100_000),
  css: z.string().max(100_000),
  backgroundUrl: z.string().max(2000).nullable(),
});

export async function saveTemplate(input: z.infer<typeof templateSchema>) {
  const user = await requireCan("certificates.manage");
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const d = parsed.data;
  const edition = await currentEdition();
  if (!edition) return fail("noEdition");
  const before = await db.certificateTemplate.findFirst({ where: { id: d.id, editionId: edition.id } });
  if (!before) return fail("notFound");
  await db.$transaction(async (tx) => {
    await tx.certificateTemplate.update({ where: { id: d.id }, data: { name: d.name, html: d.html, css: d.css, backgroundUrl: d.backgroundUrl } });
    await writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "certificateTemplate.update", entityType: "CertificateTemplate", entityId: d.id, editionId: edition.id, before: { name: before.name, htmlLength: before.html.length }, after: { name: d.name, htmlLength: d.html.length } });
  });
  revalidatePath("/setup/templates");
  revalidatePath("/certificates");
  return { ok: true as const };
}

const BG_TYPES = ["image/png", "image/jpeg", "image/webp"];

export async function uploadTemplateBackground(formData: FormData) {
  const user = await requireCan("certificates.manage");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("invalid");
  if (!BG_TYPES.includes(file.type)) return fail("badType");
  if (file.size > 8 * 1024 * 1024) return fail("tooLarge");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!imageMatches(bytes, file.type)) return fail("badType");
  const stored = await getStorage().put("certificate-backgrounds", file.name, bytes, file.type);
  await db.$transaction((tx) => writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "certificateTemplate.background", entityType: "CertificateTemplate", entityId: String(formData.get("id") ?? "-"), after: { url: stored.url } }));
  return { ok: true as const, url: stored.url };
}

const kindLocale = z.object({ kind: z.enum(["WINNER", "PARTICIPATION"]), locale: z.enum(["en", "ta"]) });

export async function duplicateTemplate(id: string) {
  const user = await requireCan("certificates.manage");
  const edition = await currentEdition();
  if (!edition) return fail("noEdition");
  const src = await db.certificateTemplate.findFirst({ where: { id, editionId: edition.id } });
  if (!src) return fail("notFound");
  const copy = await db.$transaction(async (tx) => {
    const c = await tx.certificateTemplate.create({ data: { editionId: edition.id, kind: src.kind, locale: src.locale, name: `${src.name} (copy)`, pageSize: src.pageSize, orientation: src.orientation, backgroundUrl: src.backgroundUrl, html: src.html, css: src.css, isDefault: false } });
    await writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "certificateTemplate.create", entityType: "CertificateTemplate", entityId: c.id, editionId: edition.id, after: { from: src.id } });
    return c;
  });
  revalidatePath("/setup/templates");
  return { ok: true as const, id: copy.id };
}

export async function setDefaultTemplate(id: string) {
  const user = await requireCan("certificates.manage");
  const edition = await currentEdition();
  if (!edition) return fail("noEdition");
  const t = await db.certificateTemplate.findFirst({ where: { id, editionId: edition.id } });
  if (!t) return fail("notFound");
  const k = kindLocale.safeParse({ kind: t.kind, locale: t.locale });
  if (!k.success) return fail("invalid");
  await db.$transaction(async (tx) => {
    await tx.certificateTemplate.updateMany({ where: { editionId: edition.id, kind: t.kind, locale: t.locale }, data: { isDefault: false } });
    await tx.certificateTemplate.update({ where: { id }, data: { isDefault: true } });
    await writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "certificateTemplate.setDefault", entityType: "CertificateTemplate", entityId: id, editionId: edition.id });
  });
  revalidatePath("/setup/templates");
  revalidatePath("/certificates");
  return { ok: true as const };
}

export async function deleteTemplate(id: string) {
  const user = await requireCan("certificates.manage");
  const edition = await currentEdition();
  if (!edition) return fail("noEdition");
  const t = await db.certificateTemplate.findFirst({ where: { id, editionId: edition.id }, include: { _count: { select: { certificates: true } } } });
  if (!t) return fail("notFound");
  if (t.isDefault) return fail("isDefault");
  if (t._count.certificates > 0) return fail("inUse");
  await db.$transaction(async (tx) => {
    await tx.certificateTemplate.delete({ where: { id } });
    await writeAudit(tx, { actor: { type: "user", id: user.id, name: user.name }, action: "certificateTemplate.delete", entityType: "CertificateTemplate", entityId: id, editionId: edition.id, before: { name: t.name } });
  });
  revalidatePath("/setup/templates");
  return { ok: true as const };
}
