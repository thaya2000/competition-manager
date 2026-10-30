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

/** Count of items that still block submitting: unset attendance counts as 1, a present seat counts its missing marks. */
export function blockingCount(seats: JudgeSeat[], criteria: JudgeCriterion[]) {
  let n = 0;
  for (const s of seats) {
    if (s.attendance === "UNKNOWN") n += 1;
    else if (s.attendance === "PRESENT") n += missingMarks(s, criteria);
  }
  return n;
}

export function maxTotal(criteria: JudgeCriterion[]) {
  return judgeTotal(criteria.map((c) => c.max));
}
