import { apiPost, type Failure } from "./client";
import type { Format } from "@/domain/planning";

export type ActionResult = { ok: true } | Failure;
export type SeatingResult<T = object> = ({ ok: true } & T) | Failure;

export type PlanInput = {
  competitionId: string;
  markingSchemeId?: string;
  format: Format;
  advancePerHeat: number | null;
  /** per-heat override, aligned with `heats`; null = use advancePerHeat */
  heatAdvance?: (number | null)[];
  heats: string[][];
  reason?: string;
  options?: Record<string, unknown>;
};

export const savePlan = (input: PlanInput) => apiPost("/api/planning/save-plan", input);
export const clearPlan = (input: { competitionId: string; reason?: string }) => apiPost("/api/rounds/clear-plan", input);
export const setAdvanceCounts = (input: { competitionId: string; advancePerHeat: number; heatAdvance: (number | null)[] }) =>
  apiPost("/api/planning/set-advance", input);
export const dropHeat = (input: { competitionId: string; roundId: string; reason?: string }) => apiPost("/api/planning/drop-heat", input);
export const confirmAdvancement = (input: { competitionId: string }) => apiPost("/api/advancement/confirm-advancement", input);

export const setRoundSchedule = (input: { roundId: string; roomId: string | null; scheduledAt: string | null; durationMinutes?: number }) =>
  apiPost<{ ok: true; scheduledAt: string | null; durationMinutes: number }>("/api/seating/set-round-schedule", input);
export const generateSeating = (input: { roundId: string; mode: "INDEX" | "RANDOM"; seed?: number }) =>
  apiPost<{ ok: true; seed: number | null }>("/api/seating/generate-seating", input);
export const markSeated = (input: { roundIds: string[] }) =>
  apiPost<{ ok: true; seated: string[]; skipped: string[] }>("/api/seating/mark-seated", input);
