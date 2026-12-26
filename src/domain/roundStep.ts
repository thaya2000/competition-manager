/** Where a round stands, in the order the work happens. */
export const ROUND_STEPS = ["notSeated", "seated", "marking", "done"] as const;
export type RoundStep = (typeof ROUND_STEPS)[number];

const STEP: Record<string, RoundStep> = { DRAFT: "notSeated", SEATED: "seated", MARKING: "marking", LOCKED: "done", PUBLISHED: "done" };

export const stepOf = (status: string): RoundStep => STEP[status] ?? "notSeated";
