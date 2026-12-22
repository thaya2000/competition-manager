import { apiPost } from "./client";
import { utcToZonedInput, zonedToUtc, DEFAULT_WINDOW } from "@/lib/judge/window";

export type JudgeRoundRef = {
  id: string;
  label: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  status: string;
  markSource: "PAPER" | "DIGITAL";
  competition: { name: string; nameTa: string | null };
  category: { name: string; nameTa: string | null };
  room: { name: string; building: string | null } | null;
  scheduledAt: string | null;
};
export type JudgeAssignmentView = { id: string; slot: number; round: JudgeRoundRef; sheet: "NONE" | "DRAFT" | "SUBMITTED" };
export type CodeState = "NONE" | "ACTIVE" | "UPCOMING" | "EXPIRED" | "REVOKED";
export type JudgeView = {
  id: string;
  name: string;
  title: string | null;
  phone: string | null;
  email: string | null;
  assignments: JudgeAssignmentView[];
  submitted: number;
  code: { state: CodeState; validFrom: string | null; validUntil: string | null; lastUsedAt: string | null };
};
export type RoundJudgeSetup = JudgeRoundRef & { defaultJudges: number; judgeCount: number; submittedSheets: number };

export type JudgeCard = { id: string; name: string; title: string | null; assignments: { slot: number; round: JudgeRoundRef }[] };

/** Default code validity: event day (first day of the edition, else today) 06:00 to 23:59 in the event time zone, as datetime-local strings. */
export function defaultCodeWindow(startDate: string | null, tz: string, now = new Date()) {
  const day = startDate ? startDate.slice(0, 10) : utcToZonedInput(now, tz).slice(0, 10);
  return { from: utcToZonedInput(zonedToUtc(day, DEFAULT_WINDOW.from, tz), tz), until: utcToZonedInput(zonedToUtc(day, DEFAULT_WINDOW.until, tz), tz) };
}

export type JudgeError = "invalid" | "notFound" | "hasSheets" | "slotTaken" | "alreadyAssigned" | "locked" | "reasonRequired" | "noChange" | "badWindow" | "noEdition";
export type JudgeResult<T = object> = ({ ok: true } & T) | { ok: false; error: JudgeError };

const post = <T = object>(action: string, body: unknown) => apiPost<{ ok: true } & T>(`/api/judges/${action}`, body) as Promise<JudgeResult<T>>;

type JudgeInput = { name: string; title?: string; phone?: string; email?: string };
export const createJudge = (input: JudgeInput) => post<{ id: string }>("create-judge", input);
export const updateJudge = (input: JudgeInput & { id: string }) => post("update-judge", input);
export const deleteJudge = (input: { id: string }) => post("delete-judge", input);
export const assignJudge = (input: { judgeId: string; roundId: string; slot?: number }) => post<{ slot: number }>("assign-judge", input);
export const changeSlot = (input: { assignmentId: string; slot: number }) => post("change-slot", input);
export const unassignJudge = (input: { assignmentId: string }) => post("unassign-judge", input);
export const setMarkSource = (input: { roundId: string; source: "PAPER" | "DIGITAL"; reason?: string }) => post("set-mark-source", input);
export const generateAccessCode = (input: { judgeId: string; validFrom: string; validUntil: string }) =>
  post<{ code: string; linkUrl: string; validFrom: string; validUntil: string }>("generate-access-code", input);
export const revokeAccessCode = (input: { judgeId: string }) => post<{ revoked: number }>("revoke-access-code", input);
