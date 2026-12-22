export type L = { en: string; ta: string | null };

export type Podium = { place: number; name: L; school: string; score: number | null };
export type ResultCard = {
  roundId: string;
  competition: L;
  category: L;
  publishedAt: string | null;
  places: Podium[];
};

export type RoundStatusKey = "DRAFT" | "SEATED" | "MARKING" | "LOCKED" | "PUBLISHED";
export type MarkingRow = {
  id: string;
  competition: L;
  category: L;
  label: string;
  status: RoundStatusKey;
  room: string | null;
  scheduledAt: string | null;
  judgesAssigned: number;
  judgesExpected: number;
  submitted: number;
  seats: number;
};

export type AlertKind = "ties" | "missingJudges" | "overCapacity" | "duplicates";
export type AlertGroup = {
  kind: AlertKind;
  href: string;
  items: { key: string; label: string; values: Record<string, string | number> }[];
};

export type Step = { done: number; total: number };

export type DashboardSnapshot = {
  generatedAt: string;
  tz: string;
  canApprove: boolean;
  edition: { id: string; year: number; name: L; publicResultsEnabled: boolean };
  stats: { registered: number; registeredToday: number; participations: number; competitions: number; judgesActive: number };
  pipeline: { registration: Step; planning: Step; marking: Step; results: Step; certificates: Step };
  live: ResultCard[];
  awaiting: { roundId: string; competition: L; category: L; label: string; participants: number }[];
  marking: MarkingRow[];
  charts: {
    perCategory: { code: string; name: L; count: number }[];
    overTime: { date: string; count: number; total: number }[];
  };
  certificates: { kind: "WINNER" | "PARTICIPATION"; generated: number; printed: number }[];
  alerts: AlertGroup[];
};

export type BoardSnapshot = {
  generatedAt: string;
  tz: string;
  publicResultsEnabled: boolean;
  edition: { year: number; name: L; venue: string | null; logoUrl: string | null };
  competitions: ResultCard[];
};
