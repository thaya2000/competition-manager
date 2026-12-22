/** Setup writes. Validation, permissions and audit happen in the Rust API. */
import type { ActionResult, CloneOptions } from "@/components/setup/schemas";
import type { SchemeInput, SchemeUsage } from "@/domain";
import { apiPost } from "./client";

const post = <T extends object = object>(path: string, body?: unknown) => apiPost<{ ok: true } & T>(path, body) as Promise<ActionResult<T>>;
const id = encodeURIComponent;

export const createEdition = (form: FormData) => post<{ id: string }>("/api/edition/create-edition", form);
export const updateEdition = (editionId: string, form: FormData) => post(`/api/edition/${id(editionId)}/update-edition`, form);
export const setEditionStatus = (editionId: string, to: string) => post(`/api/edition/${id(editionId)}/set-edition-status`, { to });
export const cloneIntoEdition = (targetId: string, sourceId: string, options: CloneOptions) =>
  post<{ copied: Record<string, number> }>("/api/edition/clone-into-edition", { targetId, sourceId, options });

export const createCategory = (editionId: string, input: unknown) => post<{ id: string }>(`/api/categories/${id(editionId)}/create-category`, input);
export const updateCategory = (categoryId: string, input: unknown) => post(`/api/categories/${id(categoryId)}/update-category`, input);
export const deleteCategory = (categoryId: string) => post(`/api/categories/${id(categoryId)}/delete-category`);
export const reorderCategories = (editionId: string, orderedIds: string[]) => post(`/api/categories/${id(editionId)}/reorder-categories`, { orderedIds });

export const createCompetition = (categoryId: string, input: unknown) => post<{ id: string }>(`/api/competitions/${id(categoryId)}/create-competition`, input);
export const updateCompetition = (competitionId: string, input: unknown) => post(`/api/competitions/${id(competitionId)}/update-competition`, input);
export const deleteCompetition = (competitionId: string) => post(`/api/competitions/${id(competitionId)}/delete-competition`);

export const createRoom = (editionId: string, input: unknown) => post<{ id: string }>(`/api/rooms/${id(editionId)}/create-room`, input);
export const updateRoom = (roomId: string, input: unknown) => post(`/api/rooms/${id(roomId)}/update-room`, input);
export const deleteRoom = (roomId: string) => post(`/api/rooms/${id(roomId)}/delete-room`);

export type SaveResult =
  | { ok: true; id: string; copied: boolean; repointedCompetitions: number; repointedRounds: number }
  | { ok: false; error: "invalid"; fieldErrors: Record<string, string> }
  | { ok: false; error: "notFound" | "noEdition" | "failed" }
  | { ok: false; error: "needsCopy"; usage: SchemeUsage; repoint: { competitions: number; rounds: number } };

const known = <T extends string>(error: string, keys: readonly T[]) => (keys as readonly string[]).includes(error) ? (error as T) : null;

export async function saveScheme(input: SchemeInput): Promise<SaveResult> {
  const r = (await apiPost("/api/schemes/save-scheme", input)) as SaveResult;
  if (r.ok || r.error === "invalid" || r.error === "needsCopy") return r;
  return { ok: false, error: known(r.error, ["notFound", "noEdition"]) ?? "failed" };
}

export async function duplicateScheme(schemeId: string) {
  const r = await apiPost<{ ok: true; id: string }>(`/api/schemes/${id(schemeId)}/duplicate-scheme`);
  return r.ok ? r : { ok: false as const, error: known(r.error, ["notFound"]) ?? "failed" };
}

export async function deleteScheme(schemeId: string) {
  const r = await apiPost(`/api/schemes/${id(schemeId)}/delete-scheme`);
  return r.ok ? r : { ok: false as const, error: known(r.error, ["notFound", "inUse"]) ?? "failed" };
}

export const saveTemplate = (input: { id: string; name: string; html: string; css: string; backgroundUrl: string | null }) =>
  apiPost("/api/certificates/save-template", input);
export const uploadTemplateBackground = (form: FormData) => apiPost<{ ok: true; url: string }>("/api/certificates/upload-template-background", form);
export const duplicateTemplate = (templateId: string) => apiPost<{ ok: true; id: string }>(`/api/certificates/templates/${id(templateId)}/duplicate-template`);
export const setDefaultTemplate = (templateId: string) => apiPost(`/api/certificates/templates/${id(templateId)}/set-default-template`);
export const deleteTemplate = (templateId: string) => apiPost(`/api/certificates/templates/${id(templateId)}/delete-template`);

export const updateSettings = (editionId: string, input: unknown): Promise<ActionResult> => apiPost(`/api/settings/${editionId}/update-settings`, input);
