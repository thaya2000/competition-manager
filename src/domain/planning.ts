export type Format = "SINGLE" | "HEATS_FINAL";

/** open: all rounds still DRAFT. seated: seated but no marks yet (edits need a reason). frozen: marking started. */
export type PlanLock = "open" | "seated" | "frozen";

export function planLockState(rounds: readonly { status: string }[]): PlanLock {
  if (rounds.some((r) => r.status === "MARKING" || r.status === "LOCKED" || r.status === "PUBLISHED")) return "frozen";
  if (rounds.some((r) => r.status === "SEATED")) return "seated";
  return "open";
}

/** "How many go through" can change until the final has been seated or started. */
export const advanceStillOpen = (finalStatus: string | null) => finalStatus === null || finalStatus === "DRAFT";

export function suggestFormat(count: number, threshold: number): Format {
  return count > threshold ? "HEATS_FINAL" : "SINGLE";
}

export function heatsAllLocked(heats: readonly { status: string }[]): boolean {
  return heats.length > 0 && heats.every((h) => h.status === "LOCKED" || h.status === "PUBLISHED");
}

/** How many go through from each heat until the event has its own number. */
export const DEFAULT_ADVANCE = 5;
