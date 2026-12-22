import { apiPost, type Failure } from "./client";

export type CertificateKind = "WINNER" | "PARTICIPATION";
export type Scope = { type: "all" } | { type: "category"; id: string } | { type: "competition"; id: string };
export type Generation = { kind: CertificateKind; language: "entry" | "en" | "ta"; scope: Scope; onlyUnprinted: boolean };

export type ScopeOptions = {
  categories: { id: string; name: string; nameTa: string | null; competitions: { id: string; name: string; nameTa: string | null }[] }[];
  includeAbsent: boolean;
};

type Preview = { ok: true; total: number; document: string | null; spec?: { pageSize: string; orientation: string }; name: string | null; missingTemplate: boolean };
type Plan = { ok: true; ids: string[]; batchSize: number };
type Chunk = Generation & { participationIds: string[]; label: string; part: number; parts: number };

export const previewGeneration = (input: Generation): Promise<Preview | Failure> => apiPost<Preview>("/api/certificates/preview-generation", input);
export const planGeneration = (input: Generation): Promise<Plan | Failure> => apiPost<Plan>("/api/certificates/plan-generation", input);
export const generateChunk = (input: Chunk) => apiPost<{ ok: true; batchId: string; count: number }>("/api/certificates/generate-chunk", input);
export const markBatchPrinted = (batchId: string) =>
  apiPost<{ ok: true; runs: number }>(`/api/certificates/batches/${encodeURIComponent(batchId)}/mark-batch-printed`);
