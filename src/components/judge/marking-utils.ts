import { judgeTotal } from "@/domain";
import type { JudgeCriterion, JudgeSeat } from "./types";

export type SeatState = "absent" | "complete" | "partial" | "attendance";

export function seatTotal(seat: JudgeSeat, criteria: JudgeCriterion[]) {
  return judgeTotal(criteria.map((c) => seat.marks[c.id]).filter((v): v is number => v !== undefined));
}

export function missingMarks(seat: JudgeSeat, criteria: JudgeCriterion[]) {
  return criteria.filter((c) => seat.marks[c.id] === undefined).length;
}

export function seatState(seat: JudgeSeat, criteria: JudgeCriterion[]): SeatState {
  if (seat.attendance === "ABSENT") return "absent";
  if (seat.attendance === "UNKNOWN") return "attendance";
  return missingMarks(seat, criteria) === 0 ? "complete" : "partial";
}

/** Number of participants that still block submitting: attendance not set, or present with marks missing. */
export function blockingCount(seats: JudgeSeat[], criteria: JudgeCriterion[]) {
  return seats.filter((s) => s.attendance === "UNKNOWN" || (s.attendance === "PRESENT" && missingMarks(s, criteria) > 0)).length;
}

export function maxTotal(criteria: JudgeCriterion[]) {
  return judgeTotal(criteria.map((c) => c.max));
}
