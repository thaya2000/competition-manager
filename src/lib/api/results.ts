import { apiPost } from "./client";

export type ResultCompetition = {
  id: string;
  name: string;
  category: string;
  categorySort: number;
  sortOrder: number;
  rounds: { id: string; label: string; stage: string; status: string; approved: boolean; needsReview: boolean }[];
};

export type ResultRow = {
  seatId: string;
  participationId: string;
  place: number | null;
  indexNumber: string;
  name: string;
  school: string;
  present: boolean;
  attendance: string;
  judgeTotals: (number | null)[];
  average: number | null;
  advances: boolean;
  tieAdvance: boolean;
  winner: boolean;
};

export type RoundResultsView = {
  id: string;
  label: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  status: string;
  needsReview: boolean;
  lockReason: string | null;
  approved: boolean;
  judges: { slot: number; name: string; submitted: boolean }[];
  rows: ResultRow[];
  advanceCount: number | null;
  advanceNotice: { actual: number; advanceCount: number; extra: number; score: number } | null;
  /** Winner places configured vs winners that the ranking actually yields (ties). */
  winnerPlaces: number;
  winnerCount: number;
  printedCertificates: number;
};

export type CompetitionResults = {
  id: string;
  name: string;
  category: string;
  winnerPlaces: number;
  publicEnabled: boolean;
  rounds: RoundResultsView[];
};

type Result = { ok: boolean; error?: string; detail?: string };
const post = (action: string, body: unknown): Promise<Result> => apiPost(`/api/results/${action}`, body);

export const approveWinners = (input: { roundId: string }) => post("approve-winners", input);
export const setWinnerPlaces = (input: { roundId: string; winnerPlaces: number }) => post("set-winner-places", input);
export const publishResults = (input: { roundId: string }) => post("publish-results", input);
export const unpublishResults = (input: { roundId: string }) => post("unpublish-results", input);
export const revokeApproval = (input: { roundId: string; reason: string; acknowledgePrinted?: boolean }) => post("revoke-approval", input);
