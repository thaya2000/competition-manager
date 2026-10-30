import { getRoundLabel } from "@/lib/i18n/round-label-server";
import { db } from "@/lib/db";
import { DEFAULT_WINDOW, utcToZonedInput, zonedToUtc } from "@/lib/judge/window";

export type JudgeRoundRef = {
  id: string;
  label: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  status: string;
  markSource: "PAPER" | "DIGITAL";
  competition: { name: string; nameTa: string | null };
  category: { name: string; nameTa: string | null };
  room: { name: string; building: string | null } | null;
  scheduledAt: string | null;
};
export type JudgeAssignmentView = { id: string; slot: number; round: JudgeRoundRef; sheet: "NONE" | "DRAFT" | "SUBMITTED" };
export type CodeState = "NONE" | "ACTIVE" | "UPCOMING" | "EXPIRED" | "REVOKED";
export type JudgeView = {
  id: string;
  name: string;
  title: string | null;
  phone: string | null;
  email: string | null;
  assignments: JudgeAssignmentView[];
  submitted: number;
  code: { state: CodeState; validFrom: string | null; validUntil: string | null; lastUsedAt: string | null };
};
export type RoundJudgeSetup = JudgeRoundRef & { defaultJudges: number; judgeCount: number; submittedSheets: number };

export function codeState(c: { validFrom: Date; validUntil: Date; revokedAt: Date | null } | undefined, now = new Date()): CodeState {
  if (!c) return "NONE";
  if (c.revokedAt) return "REVOKED";
  if (c.validUntil <= now) return "EXPIRED";
  if (c.validFrom > now) return "UPCOMING";
  return "ACTIVE";
}

const roundInclude = {
  room: { select: { name: true, building: true } },
  competition: { select: { name: true, nameTa: true, defaultJudges: true, sortOrder: true, ageCategory: { select: { name: true, nameTa: true, sortOrder: true } } } },
} as const;

type RoundRow = {
  id: string; label: string; sequence: number; stage: JudgeRoundRef["stage"]; status: string; markSource: JudgeRoundRef["markSource"]; scheduledAt: Date | null;
  room: { name: string; building: string | null } | null;
  competition: { name: string; nameTa: string | null; ageCategory: { name: string; nameTa: string | null } };
};
const toRef = (r: RoundRow, roundLabel: (r: RoundRow) => string): JudgeRoundRef => ({
  id: r.id, label: roundLabel(r), stage: r.stage, status: r.status, markSource: r.markSource,
  competition: { name: r.competition.name, nameTa: r.competition.nameTa },
  category: { name: r.competition.ageCategory.name, nameTa: r.competition.ageCategory.nameTa },
  room: r.room, scheduledAt: r.scheduledAt?.toISOString() ?? null,
});

/** Default code validity: event day (first day of the edition, else today) 06:00 to 23:59 in TZ_EVENT, as datetime-local strings. */
export function defaultCodeWindow(startDate: Date | null, tz: string, now = new Date()) {
  const day = startDate ? startDate.toISOString().slice(0, 10) : utcToZonedInput(now, tz).slice(0, 10);
  return {
    from: utcToZonedInput(zonedToUtc(day, DEFAULT_WINDOW.from, tz), tz),
    until: utcToZonedInput(zonedToUtc(day, DEFAULT_WINDOW.until, tz), tz),
  };
}

export async function getJudgesData(editionId: string) {
  const roundLabel = await getRoundLabel();
  const [judges, rounds] = await Promise.all([
    db.judge.findMany({
      where: { editionId },
      orderBy: { name: "asc" },
      include: {
        assignments: { include: { round: { include: roundInclude } }, orderBy: { round: { scheduledAt: "asc" } } },
        sheets: { select: { roundId: true, status: true } },
        accessCodes: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
    db.round.findMany({
      where: { competition: { ageCategory: { editionId } } },
      include: { ...roundInclude, judges: { select: { id: true } }, sheets: { select: { status: true } } },
    }),
  ]);
  const now = new Date();
  const judgeViews: JudgeView[] = judges.map((j) => {
    const sheetOf = new Map(j.sheets.map((s) => [s.roundId, s.status]));
    const assignments = j.assignments.map((a) => ({ id: a.id, slot: a.slot, round: toRef(a.round, roundLabel), sheet: sheetOf.get(a.roundId) ?? ("NONE" as const) }));
    const c = j.accessCodes[0];
    return {
      id: j.id, name: j.name, title: j.title, phone: j.phone, email: j.email, assignments,
      submitted: assignments.filter((a) => a.sheet === "SUBMITTED").length,
      code: { state: codeState(c, now), validFrom: c?.validFrom.toISOString() ?? null, validUntil: c?.validUntil.toISOString() ?? null, lastUsedAt: c?.lastUsedAt?.toISOString() ?? null },
    };
  });
  rounds.sort(
    (a, b) =>
      a.competition.ageCategory.sortOrder - b.competition.ageCategory.sortOrder ||
      a.competition.sortOrder - b.competition.sortOrder ||
      a.sequence - b.sequence,
  );
  const roundViews: RoundJudgeSetup[] = rounds.map((r) => ({
    ...toRef(r, roundLabel),
    defaultJudges: r.competition.defaultJudges,
    judgeCount: r.judges.length,
    submittedSheets: r.sheets.filter((s) => s.status === "SUBMITTED").length,
  }));
  return { judges: judgeViews, rounds: roundViews };
}

/** Sheets submitted vs expected per judge, for the dashboard. */
export async function getJudgeProgress(editionId: string) {
  const { judges } = await getJudgesData(editionId);
  return judges.map((j) => ({ judgeId: j.id, name: j.name, assigned: j.assignments.length, submitted: j.submitted }));
}

export async function getJudgeCardData(editionId: string, judgeId: string) {
  const roundLabel = await getRoundLabel();
  const j = await db.judge.findFirst({
    where: { id: judgeId, editionId },
    include: { assignments: { include: { round: { include: roundInclude } }, orderBy: { round: { scheduledAt: "asc" } } } },
  });
  if (!j) return null;
  return {
    id: j.id, name: j.name, title: j.title,
    assignments: j.assignments.map((a) => ({ slot: a.slot, round: toRef(a.round, roundLabel) })),
  };
}
