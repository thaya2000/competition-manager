export type TemplateContext = { [key: string]: unknown };

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function lookup(ctx: TemplateContext, path: string): unknown {
  let cur: unknown = ctx;
  for (const part of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export interface RenderOptions {
  /** placeholder paths inserted unescaped (trusted HTML, e.g. "signatures") */
  rawKeys?: readonly string[];
}

/**
 * Tiny safe Mustache-style renderer: only {{path.to.value}} substitution, no logic.
 * Values are HTML-escaped; unknown placeholders render as an empty string.
 */
export function renderTemplate(
  template: string,
  ctx: TemplateContext,
  opts: RenderOptions = {},
): string {
  const raw = new Set(opts.rawKeys ?? []);
  return template.replace(
    /\{\{\s*([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*\}\}/g,
    (_m, path: string) => {
      const v = lookup(ctx, path);
      if (v === null || v === undefined || typeof v === "object") return "";
      const s = String(v);
      return raw.has(path) ? s : escapeHtml(s);
    },
  );
}

export const CERTIFICATE_PLACEHOLDERS = [
  "participant.fullName",
  "participant.fullNameTa",
  "participant.indexNumber",
  "participant.school",
  "participant.grade",
  "competition.name",
  "category.name",
  "place",
  "placeOrdinal",
  "edition.name",
  "edition.year",
  "date",
  "serial",
  "verifyUrl",
  "qrDataUrl",
  "logoUrl",
  "backgroundUrl",
  "signatures",
] as const;

export function ordinalEn(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

const TA_ORDINALS: Record<number, string> = {
  1: "முதலாம்",
  2: "இரண்டாம்",
  3: "மூன்றாம்",
  4: "நான்காம்",
  5: "ஐந்தாம்",
  6: "ஆறாம்",
  7: "ஏழாம்",
  8: "எட்டாம்",
  9: "ஒன்பதாம்",
  10: "பத்தாம்",
};

export function ordinalTa(n: number): string {
  return TA_ORDINALS[n] ?? `${n}ஆம்`;
}

export function ordinal(n: number, locale: "en" | "ta"): string {
  return locale === "ta" ? ordinalTa(n) : ordinalEn(n);
}

/** e.g. formatSerial("CERT", 2026, 7) => "CERT-2026-00007" */
export function formatSerial(prefix: string, year: number, seq: number, width = 5): string {
  return [prefix, String(year), String(seq).padStart(width, "0")].filter(Boolean).join("-");
}

/** Runs over the batch size are stored as separate batches labelled "<label> (2/5)". */
export function parseRunLabel(label: string | null | undefined): { base: string; part: number; parts: number } | null {
  const m = /^(.*?)\s*\((\d+)\/(\d+)\)$/.exec((label ?? "").trim());
  if (!m) return null;
  const part = Number(m[2]);
  const parts = Number(m[3]);
  return parts > 1 && part >= 1 && part <= parts ? { base: m[1], part, parts } : null;
}

/** Safe file-name stem for downloads. */
export function fileStem(input: string | null | undefined, fallback = "certificates"): string {
  return (input ?? "").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || fallback;
}
