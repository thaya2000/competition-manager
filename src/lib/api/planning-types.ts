import type { Format } from "@/domain/planning";

export type CountCell = {
  competitionId: string;
  count: number;
  format: Format | null;
  suggested: Format;
  roundCount: number;
  heatCount: number;
};
export type CountsMatrix = {
  threshold: number;
  columns: { code: string; name: string }[];
  rows: { id: string; code: string; name: string; cells: Record<string, CountCell | undefined>; total: number }[];
  colTotals: Record<string, number>;
  grandTotal: number;
  max: number;
};
export type PlannerParticipant = {
  id: string; // participation id
  indexNumber: string;
  indexSeq: number;
  school: string;
  name: string;
  /** Sent for the planner list only, not for heat blocks. */
  grade?: string;
  personCode?: string;
};
export type PlannerRound = {
  id: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  label: string;
  sequence: number;
  status: string;
  advanceCount: number | null;
  roomName: string | null;
  participationIds: string[];
};
export type PlannerData = {
  schemeId: string | null;
  schemes: { id: string; name: string }[];
  competition: {
    id: string;
    code: string;
    name: string;
    format: Format | null;
    advancePerHeat: number | null;
    category: { id: string; name: string };
    editionId: string;
  };
  threshold: number;
  participants: PlannerParticipant[];
  rounds: PlannerRound[];
};
export type HeatEntry = {
  seatId: string;
  participationId: string;
  indexNumber: string;
  indexSeq: number;
  school: string;
  name: string;
  score: number | null;
  present: boolean;
};
export type HeatBlock = {
  roundId: string;
  label: string;
  sequence: number;
  status: string;
  advanceCount: number | null;
  entries: HeatEntry[];
};
export type RoundRow = {
  id: string;
  competitionId: string;
  competitionName: string;
  categoryName: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  label: string;
  status: string;
  seatCount: number;
  roomName: string | null;
  scheduledAt: string | null;
  needsReview: boolean;
};

export type SeatingRound = {
  id: string;
  label: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  status: "DRAFT" | "SEATED" | "MARKING" | "LOCKED" | "PUBLISHED";
  competition: { name: string; nameTa: string | null };
  category: { name: string; nameTa: string | null };
  roomId: string | null;
  scheduledAt: string | null;
  seats: number;
  durationMinutes: number;
  /** rooms the event may use; empty = any */
  allowedRoomIds: string[];
};
export type SeatingRoom = { id: string; name: string; building: string | null; capacity: number };

export type PrintLocale = "en" | "ta";

export type PrintSeat = { seat: number; indexNumber: string; name: string; school: string; grade: string };
export type PrintCriterion = { id: string; name: string; max: number };
export type PrintRound = {
  id: string;
  editionName: string;
  year: number;
  venue: string | null;
  category: string;
  competition: string;
  roundLabel: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  room: string | null;
  scheduledAt: string | null;
  criteria: PrintCriterion[];
  /** Judge slots for mark sheets: assigned judges, or blank slots (name null) from the competition default. */
  judges: { slot: number; name: string | null }[];
  seats: PrintSeat[];
};

export type PrintSlipItem = { competition: string; round: string | null; room: string | null; scheduledAt: string | null; seat: number | null };
export type PrintSlip = { indexNumber: string; name: string; school: string; grade: string; category: string; items: PrintSlipItem[] };

export type PrintContext = { editionName: string; year: number; venue: string | null };

export type PrintOptions = { id: string; name: string; competitions: { id: string; name: string; rounds: { id: string; label: string; seats: number }[] }[] }[];
