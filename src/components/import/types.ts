import type { ImportField } from "@/domain/import";

export type Mapping = Record<ImportField, number | null>;

export type ParsedUpload = {
  fileName: string;
  fileHash: string;
  headers: string[];
  rows: { line: number; cells: string[] }[];
  mapping: Mapping;
  existing: { batchId: string; status: "RUNNING" | "DONE" } | null;
};

/** Edition reference data for inline fixes (labels already localised by the page). */
export type ImportLookups = {
  categories: { code: string; label: string; competitions: { code: string; label: string }[] }[];
};
