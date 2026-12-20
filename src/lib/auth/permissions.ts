export type Role = "ADMIN" | "ORGANIZER" | "DATA_ENTRY";

export type Action =
  | "users.manage"
  | "setup.manage"
  | "registration.write"
  | "planning.manage"
  | "judges.manage"
  | "marks.enter"
  | "marksheet.submit"
  | "marksheet.unlock"
  | "advancement.confirm"
  | "winners.approve"
  | "certificates.manage"
  | "audit.read"
  | "dashboard.view";

const MATRIX: Record<Action, Role[]> = {
  "users.manage": ["ADMIN"],
  "setup.manage": ["ADMIN", "ORGANIZER"],
  "registration.write": ["ADMIN", "ORGANIZER", "DATA_ENTRY"],
  "planning.manage": ["ADMIN", "ORGANIZER"],
  "judges.manage": ["ADMIN", "ORGANIZER"],
  "marks.enter": ["ADMIN", "ORGANIZER", "DATA_ENTRY"],
  "marksheet.submit": ["ADMIN", "ORGANIZER", "DATA_ENTRY"],
  "marksheet.unlock": ["ADMIN"],
  "advancement.confirm": ["ADMIN", "ORGANIZER"],
  "winners.approve": ["ADMIN", "ORGANIZER"], // owner rule 2026-12-20: organizers may approve too
  "certificates.manage": ["ADMIN", "ORGANIZER"],
  "audit.read": ["ADMIN", "ORGANIZER"],
  "dashboard.view": ["ADMIN", "ORGANIZER", "DATA_ENTRY"],
};

export function can(user: { role: Role } | null | undefined, action: Action): boolean {
  return !!user && MATRIX[action].includes(user.role);
}

export class ForbiddenError extends Error {
  constructor(action: string) {
    super(`Forbidden: ${action}`);
    this.name = "ForbiddenError";
  }
}

export function assertCan(user: { role: Role } | null | undefined, action: Action): asserts user {
  if (!can(user, action)) throw new ForbiddenError(action);
}
