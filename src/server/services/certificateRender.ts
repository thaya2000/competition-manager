import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { ordinal } from "@/domain/certificates";
import { renderCertificateBody } from "@/components/certificates/document";
import { db } from "@/lib/db";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alikes (0/O, 1/I)

export function newVerifyCode(len = 10) {
  return Array.from(randomBytes(len), (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function appUrl() {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export const verifyUrlFor = (code: string) => `${appUrl()}/verify/${code}`;

export function qrDataUrl(url: string) {
  return QRCode.toDataURL(url, { margin: 1, width: 240, errorCorrectionLevel: "M" });
}

const pick = (loc: string, en: string, ta?: string | null) => (loc === "ta" && ta ? ta : en);

export function loadForRender(ids: string[]) {
  return db.certificate.findMany({
    where: { id: { in: ids } },
    include: {
      template: true,
      entry: { include: { person: true, ageCategory: true, edition: true } },
      participation: { include: { competition: true } },
    },
    orderBy: { serial: "asc" },
  });
}

export type RenderableCertificate = Awaited<ReturnType<typeof loadForRender>>[number];

type CtxInput = Pick<RenderableCertificate, "locale" | "entry" | "participation" | "place" | "createdAt" | "serial" | "verifyCode"> & { template: { backgroundUrl: string | null } };

export function buildContext(c: CtxInput, qr: string): Record<string, unknown> {
  const loc = c.locale === "ta" ? "ta" : "en";
  const p = c.entry.person;
  const en = `${p.firstName} ${p.lastName}`.trim();
  const ta = [p.firstNameTa, p.lastNameTa].filter(Boolean).join(" ") || en;
  const ed = c.entry.edition;
  return {
    participant: { fullName: en, fullNameTa: ta, indexNumber: c.entry.indexNumber, school: c.entry.school, grade: c.entry.grade },
    competition: { name: c.participation ? pick(loc, c.participation.competition.name, c.participation.competition.nameTa) : "" },
    category: { name: pick(loc, c.entry.ageCategory.name, c.entry.ageCategory.nameTa) },
    place: c.place ?? "",
    placeOrdinal: c.place ? ordinal(c.place, loc) : "",
    edition: { name: pick(loc, ed.name, ed.nameTa), year: ed.year },
    date: c.createdAt.toLocaleDateString(loc === "ta" ? "ta-LK" : "en-GB", { dateStyle: "long", timeZone: process.env.TZ_EVENT ?? "Asia/Colombo" }),
    serial: c.serial,
    verifyUrl: verifyUrlFor(c.verifyCode),
    qrDataUrl: qr,
    logoUrl: ed.logoUrl ?? "",
    backgroundUrl: c.template.backgroundUrl ?? "",
    signatures: "",
  };
}

/** Render certificates to HTML bodies (one per certificate) plus the distinct template CSS. */
export async function renderCertificates(ids: string[]) {
  const certs = await loadForRender(ids);
  const bodies: { id: string; html: string; lang: string }[] = [];
  const css = new Map<string, string>();
  for (const c of certs) {
    const qr = await qrDataUrl(verifyUrlFor(c.verifyCode));
    bodies.push({ id: c.id, html: renderCertificateBody(c.template.html, buildContext(c, qr)), lang: c.locale });
    css.set(c.templateId, c.template.css ?? "");
  }
  const t = certs[0]?.template;
  return { bodies, css: [...css.values()].join("\n"), spec: { pageSize: t?.pageSize ?? "A4", orientation: t?.orientation ?? "landscape" } };
}

/** Unsaved preview of the first candidate; serial and code are placeholders. */
export async function renderPreview(participationId: string, kind: "WINNER" | "PARTICIPATION", locale: "en" | "ta", tpl: { html: string; css: string | null; backgroundUrl: string | null; pageSize: string; orientation: string }) {
  const p = await db.participation.findUnique({
    where: { id: participationId },
    include: { competition: true, award: true, entry: { include: { person: true, ageCategory: true, edition: true } } },
  });
  if (!p) return null;
  const code = "PREVIEW0000";
  const html = renderCertificateBody(
    tpl.html,
    buildContext(
      { locale, entry: p.entry, participation: p, place: kind === "WINNER" ? (p.award?.place ?? null) : null, createdAt: new Date(), serial: `${p.entry.edition.year}-${kind === "WINNER" ? "W" : "P"}-00000`, verifyCode: code, template: tpl },
      await qrDataUrl(verifyUrlFor(code)),
    ),
  );
  return { html, css: tpl.css ?? "", spec: { pageSize: tpl.pageSize, orientation: tpl.orientation }, name: `${p.entry.person.firstName} ${p.entry.person.lastName}` };
}
