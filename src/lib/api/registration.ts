/** Registration, people, entry and import calls. Validation, permissions and audit happen in the Rust API. */
import type { RegistrationInput } from "@/components/register/schema";
import type { ImportRowResult } from "@/domain/import";
import type { ReportRow } from "@/server/services/importer";
import { apiGet, apiPost } from "./client";
import type { EntryDetail, PersonBrief, PersonDetails, PersonMatch } from "./registration-types";

const query = (params: Record<string, string>) => new URLSearchParams(params).toString();
const items = async <T,>(path: string) => (await apiGet<{ items: T[] }>(path))?.items ?? [];
type Fail = { ok: false; error: string };

export type CreateRegistrationResult =
  | { ok: true; entryId: string; indexNumber: string; personId: string; personCode: string; personName: string }
  | {
      ok: false;
      error: "validation" | "noEdition" | "edition" | "category" | "competitions" | "personNotFound" | "alreadyRegistered" | "failed";
      /** Field paths (e.g. "person.dateOfBirth", "school") that failed validation. */
      fields?: string[];
      entryId?: string;
    };
export type DuplicateCheck = { exact: PersonDetails[]; likely: PersonDetails[] };

export async function createRegistration(input: RegistrationInput): Promise<CreateRegistrationResult> {
  const r = (await apiPost("/api/registration/create-registration", input)) as CreateRegistrationResult | (Fail & { fieldErrors?: Record<string, string> });
  if (!r.ok && r.error === "invalid") return { ok: false, error: "validation", fields: Object.keys(("fieldErrors" in r && r.fieldErrors) || {}) };
  return r as CreateRegistrationResult;
}
export const searchPeopleAction = (term: string) => items<PersonMatch>(`/api/registration/search-people-action?${query({ query: term })}`);
export const searchSchoolsAction = (term: string) => items<string>(`/api/registration/search-schools-action?${query({ query: term })}`);
export const checkDuplicatesAction = async (p: { firstName: string; lastName: string; dateOfBirth: string; phone: string }): Promise<DuplicateCheck> =>
  (await apiGet<DuplicateCheck>(`/api/registration/check-duplicates-action?${query(p)}`)) ?? { exact: [], likely: [] };
export const getPersonMatchAction = (id: string) => apiGet<PersonMatch>(`/api/registration/get-person-match-action?${query({ id })}`);

export const updatePerson = (input: Record<string, string | null | undefined>) => apiPost("/api/people/update-person", input);
export const searchPeopleForMerge = (q: string) => items<PersonBrief>(`/api/people/search-people-for-merge?${query({ q })}`);
export const mergePeople = async (input: { keepId: string; removeId: string }) =>
  (await apiPost("/api/people/merge-people", input)) as { ok: true; moved: number } | (Fail & { conflictYears?: number[] });

export const loadEntryDetail = (entryId: string) => apiGet<EntryDetail>(`/api/entries/load-entry-detail?${query({ entryId })}`);
export const updateEntry = (input: unknown) => apiPost("/api/entries/update-entry", input);
export const setEntriesStatus = (input: unknown) => apiPost<{ ok: true; count: number }>("/api/entries/set-entries-status", input);
export const reissueIndexNumber = (input: { entryId: string; reason: string }) =>
  apiPost<{ ok: true; indexNumber: string }>("/api/entries/reissue-index-number", input);

/** The import screens call a rejected request "validation". */
async function importPost<T>(path: string, input: unknown): Promise<({ ok: true } & T) | Fail> {
  const r = (await apiPost(path, input)) as ({ ok: true } & T) | Fail;
  return !r.ok && r.error === "invalid" ? { ok: false, error: "validation" } : r;
}
export const validateRowsAction = (input: unknown) => importPost<{ rows: ImportRowResult[] }>("/api/import/validate-rows-action", input);
export const startImportAction = (input: unknown) => importPost<{ batchId: string; existing: "RUNNING" | "DONE" | null }>("/api/import/start-import-action", input);
export const commitChunkAction = (input: unknown) => importPost<{ rows: ReportRow[]; persons: Record<number, string> }>("/api/import/commit-chunk-action", input);
export const finishImportAction = (input: { batchId: string }) => importPost<object>("/api/import/finish-import-action", input);
