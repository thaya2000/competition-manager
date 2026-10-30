export type JudgeCriterion = { id: string; name: string; description: string | null; max: number; step: number };

export type JudgeSeat = {
  seatId: string;
  seatNumber: number;
  indexNumber: string;
  name: string;
  attendance: "UNKNOWN" | "PRESENT" | "ABSENT";
  marks: Record<string, number>;
  note: string;
};

export type JudgeMarkingData = {
  roundId: string;
  competition: string;
  category: string;
  roundLabel: string;
  room: string | null;
  scheduledAt: string | null;
  /** DRAFT sheet on an open round is editable; anything else is read-only. */
  editable: boolean;
  submittedAt: string | null;
  roundClosed: boolean;
  criteria: JudgeCriterion[];
  seats: JudgeSeat[];
};

export type JudgeRoundCard = {
  roundId: string;
  competition: string;
  category: string;
  roundLabel: string;
  room: string | null;
  scheduledAt: string | null;
  status: "DRAFT" | "SEATED" | "MARKING" | "LOCKED" | "PUBLISHED";
  submitted: boolean;
  total: number;
  done: number;
};

export type SaveChange = {
  seatId: string;
  criterionId?: string;
  /** null clears the mark. */
  value?: number | null;
  attendance?: "PRESENT" | "ABSENT";
  note?: string;
};
