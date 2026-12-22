import { apiPost, type Failure } from "./client";

export type UserRow = {
  id: string; name: string; email: string; role: "ADMIN" | "ORGANIZER" | "DATA_ENTRY";
  locale: string; active: boolean; lastLoginAt: string | null; createdAt: string;
};

export type AuditFilters = { actor?: string; action?: string; entity?: string; from?: string; to?: string; edition?: string; page?: number };

// Error values are message keys under admin.users.errors.
type Result = { ok: true } | Failure;
const user = (action: string, input: unknown): Promise<Result> => apiPost(`/api/users/${action}`, input);
export const createUser = (input: unknown) => user("create-user", input);
export const updateUser = (input: unknown) => user("update-user", input);
export const setUserActive = (input: unknown) => user("set-user-active", input);
export const resetUserPassword = (input: unknown) => user("reset-user-password", input);
