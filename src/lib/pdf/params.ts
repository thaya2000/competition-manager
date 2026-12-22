import { z } from "zod";

export const PRINT_KINDS = ["marksheets", "attendance", "doors", "slips"] as const;
export const PRINT_SCOPES = ["round", "competition", "category", "all"] as const;

export type PrintKind = (typeof PRINT_KINDS)[number];
export type PrintScope = (typeof PRINT_SCOPES)[number];

export const printParamsSchema = z
  .object({
    kind: z.enum(PRINT_KINDS),
    scope: z.enum(PRINT_SCOPES),
    id: z.string().min(1).optional(),
    edition: z.string().min(1),
    locale: z.enum(["en", "ta"]).default("en"),
  })
  .refine((p) => p.scope === "all" || !!p.id, { message: "id is required unless scope is all", path: ["id"] });

export type PrintParams = z.infer<typeof printParamsSchema>;

/** Print page path for a document. The same string is what a print token is bound to. */
export function buildPrintPath(p: PrintParams): string {
  const q = new URLSearchParams({ edition: p.edition, locale: p.locale, scope: p.scope });
  if (p.id) q.set("id", p.id);
  q.set("kind", p.kind);
  return `/print/view?${q.toString()}`;
}
