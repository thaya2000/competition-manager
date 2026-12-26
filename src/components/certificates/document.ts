import { renderTemplate, CERTIFICATE_PLACEHOLDERS } from "@/domain/certificates";

export const PAGE_MM = { A4: { w: 297, h: 210 }, A5: { w: 210, h: 148 }, LETTER: { w: 279, h: 216 } } as const;

export type PageSpec = { pageSize: string; orientation: string };

/** Page size in CSS px at 96dpi for the preview scaler. */
export function pagePx(spec: PageSpec) {
  const base = PAGE_MM[(spec.pageSize.toUpperCase() as keyof typeof PAGE_MM)] ?? PAGE_MM.A4;
  const [w, h] = spec.orientation === "portrait" ? [base.h, base.w] : [base.w, base.h];
  const px = (mm: number) => Math.round((mm / 25.4) * 96);
  return { w: px(w), h: px(h) };
}

/** Render one template body with data; `signatures` is the only trusted-HTML key. */
export function renderCertificateBody(html: string, ctx: Record<string, unknown>) {
  return renderTemplate(html, ctx, { rawKeys: ["signatures"] });
}

/** Self-contained document for iframes (preview). */
export function certificateDocument(opts: { bodies: string[]; css: string; lang: string; spec: PageSpec }) {
  const sheet = opts.bodies.map((b) => `<section class="cm-page">${b}</section>`).join("");
  return `<!doctype html><html lang="${opts.lang === "ta" ? "ta" : "en"}"><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}.cm-page{overflow:hidden}.cm-page+.cm-page{break-before:page}${opts.css}</style></head><body>${sheet}</body></html>`;
}

export const SAMPLE_QR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#fff"/><path d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0zM4 4h1v1H4zM6 5h2v1H6zM5 7h3v1H5z" fill="#102a56"/></svg>',
  );

/** Sample data for template previews; same keys as CERTIFICATE_PLACEHOLDERS. */
export function sampleContext(locale: "en" | "ta", kind: "WINNER" | "PARTICIPATION"): Record<string, unknown> {
  const ta = locale === "ta";
  return {
    participant: { fullName: "Aaran Selvam", fullNameTa: "ஆரன் செல்வம்", indexNumber: "26-A-0042", school: ta ? "யாழ் மத்திய கல்லூரி" : "Jaffna Central College", grade: "5" },
    competition: { name: ta ? "பேச்சுப் போட்டி" : "Speech" },
    category: { name: ta ? "கீழ்ப்பிரிவு" : "Junior" },
    place: kind === "WINNER" ? 1 : "",
    placeOrdinal: kind === "WINNER" ? (ta ? "முதலாம்" : "1st") : "",
    edition: { name: ta ? "தமிழ் விழா 2026" : "Tamil Festival 2026", year: 2026 },
    date: new Date(Date.UTC(2026, 10, 14)).toLocaleDateString(ta ? "ta-LK" : "en-GB", { dateStyle: "long", timeZone: "UTC" }),
    serial: kind === "WINNER" ? "2026-W-00012" : "2026-P-00012",
    verifyUrl: "https://example.org/verify/ABCD2345EF",
    qrDataUrl: SAMPLE_QR,
    logoUrl: "",
    backgroundUrl: "",
    signatures: "",
  };
}

export { CERTIFICATE_PLACEHOLDERS };
