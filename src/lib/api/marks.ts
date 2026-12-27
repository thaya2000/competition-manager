import { apiPost, type Failure } from "./client";

export type MarkableRound = {
  id: string;
  label: string;
  stage: string;
  status: string;
  markSource: "PAPER" | "DIGITAL" | "BOTH";
  competition: string;
  category: string;
  categorySort: number;
  competitionSort: number;
  sequence: number;
  seats: number;
  judges: number;
  submitted: number;
  roomName: string | null;
};

export type SheetData = {
  round: {
    id: string; label: string; stage: string; status: string; markSource: "PAPER" | "DIGITAL" | "BOTH";
    competition: string; category: string; lockReason: string | null; approved: boolean; hasAdvancement: boolean;
  };
  slots: { slot: number; judgeId: string; judgeName: string; submitted: boolean }[];
  judgeId: string | null;
  sheet: { status: "DRAFT" | "SUBMITTED"; submittedAt: string | null } | null;
  criteria: { id: string; name: string; max: number; step: number }[];
  rows: {
    seatId: string; seatNumber: number; indexNumber: string; name: string; school: string;
    attendance: "UNKNOWN" | "PRESENT" | "ABSENT"; marks: Record<string, number>; finalMark?: number | null;
  }[];
  roundSubmitted: number;
  roundAssigned: number;
};

type Fail = Failure & { detail?: string };
const post = <T = object>(action: string, body: unknown) => apiPost<{ ok: true } & T>(`/api/marks/${action}`, body) as Promise<({ ok: true } & T) | Fail>;

export const saveMark = (input: { roundId: string; judgeId: string; seatId: string; criterionId: string; value: number | null }) => post<{ total: number }>("save-mark", input);
export const saveFinal = (input: { roundId: string; seatId: string; value: number | null }) => post("save-final", input);
export const setAttendance = (input: { roundId: string; seatId: string; attendance: "PRESENT" | "ABSENT" | "UNKNOWN" }) => post("set-attendance", input);
export const submitSheet = (input: { roundId: string; judgeId: string }) => post<{ roundLocked: boolean }>("submit-sheet", input);
export const lockRound = (input: { roundId: string; reason?: string }) => post("lock-round", input);
export const unlockSheet = (input: { roundId: string; judgeId: string; reason: string }) => post<{ downstream: boolean }>("unlock-sheet", input);
export const switchRoundToPaper = (input: { roundId: string; reason: string }) => post("switch-round-to-paper", input);
