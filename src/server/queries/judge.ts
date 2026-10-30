import { getRoundLabel } from "@/lib/i18n/round-label-server";
import { db } from "@/lib/db";
import { localized } from "@/lib/i18n/localized";
import type { JudgeMarkingData, JudgeRoundCard } from "@/components/judge/types";

const personName = (locale: string, p: { firstName: string; lastName: string; firstNameTa: string | null; lastNameTa: string | null }) =>
  `${localized(locale, p.firstName, p.firstNameTa)} ${localized(locale, p.lastName, p.lastNameTa)}`.trim();

/** Per-participant notes live in MarkSheet.notes as JSON {"v":1,"seats":{seatId:text}}. */
export function parseSheetNotes(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const j = JSON.parse(raw) as { seats?: Record<string, string> };
    return j.seats && typeof j.seats === "object" ? j.seats : {};
  } catch {
    return {};
  }
}

export function stringifySheetNotes(seats: Record<string, string>) {
  return JSON.stringify({ v: 1, seats });
}

const roundInclude = {
  room: true,
  competition: { include: { ageCategory: true, markingScheme: { include: { criteria: { orderBy: { sortOrder: "asc" as const } } } } } },
  schemeOverride: { include: { criteria: { orderBy: { sortOrder: "asc" as const } } } },
};

/** Only DIGITAL rounds assigned to this judge (and already seated) are visible. */
export async function judgeRounds(judgeId: string, locale: string): Promise<JudgeRoundCard[]> {
  const roundLabel = await getRoundLabel(locale);
  const assignments = await db.judgeAssignment.findMany({
    where: { judgeId, round: { markSource: "DIGITAL", status: { not: "DRAFT" } } },
    include: {
      round: {
        include: {
          ...roundInclude,
          seats: { select: { id: true, attendance: true } },
          sheets: { where: { judgeId }, include: { marks: { select: { seatId: true, criterionId: true } } } },
        },
      },
    },
  });
  const cards = assignments.map((a): JudgeRoundCard => {
    const r = a.round;
    const crit = (r.schemeOverride ?? r.competition.markingScheme).criteria;
    const sheet = r.sheets[0];
    const counts = new Map<string, number>();
    sheet?.marks.forEach((m) => counts.set(m.seatId, (counts.get(m.seatId) ?? 0) + 1));
    const active = r.seats.filter((s) => s.attendance !== "ABSENT");
    const done = active.filter((s) => (counts.get(s.id) ?? 0) >= crit.length).length;
    return {
      roundId: r.id,
      competition: localized(locale, r.competition.name, r.competition.nameTa),
      category: localized(locale, r.competition.ageCategory.name, r.competition.ageCategory.nameTa),
      roundLabel: roundLabel(r),
      room: r.room?.name ?? null,
      scheduledAt: r.scheduledAt?.toISOString() ?? null,
      status: r.status,
      submitted: sheet?.status === "SUBMITTED",
      total: active.length,
      done,
    };
  });
  return cards.sort((a, b) => (a.scheduledAt ?? "9").localeCompare(b.scheduledAt ?? "9") || a.competition.localeCompare(b.competition));
}

/** Returns null unless the round is a DIGITAL round assigned to this judge. */
export async function judgeMarkingData(judgeId: string, roundId: string, locale: string): Promise<JudgeMarkingData | null> {
  const roundLabel = await getRoundLabel(locale);
  const a = await db.judgeAssignment.findUnique({
    where: { judgeId_roundId: { judgeId, roundId } },
    include: {
      round: {
        include: {
          ...roundInclude,
          seats: {
            orderBy: { seatNumber: "asc" },
            include: { participation: { include: { entry: { include: { person: true } } } } },
          },
          sheets: { where: { judgeId }, include: { marks: true } },
        },
      },
    },
  });
  if (!a || a.round.markSource !== "DIGITAL" || a.round.status === "DRAFT") return null;
  const r = a.round;
  const scheme = r.schemeOverride ?? r.competition.markingScheme;
  const sheet = r.sheets[0];
  const notes = parseSheetNotes(sheet?.notes ?? null);
  const roundClosed = r.status === "LOCKED" || r.status === "PUBLISHED";
  const byKey = new Map<string, number>();
  sheet?.marks.forEach((m) => byKey.set(`${m.seatId}:${m.criterionId}`, Number(m.value)));
  return {
    roundId: r.id,
    competition: localized(locale, r.competition.name, r.competition.nameTa),
    category: localized(locale, r.competition.ageCategory.name, r.competition.ageCategory.nameTa),
    roundLabel: roundLabel(r),
    room: r.room?.name ?? null,
    scheduledAt: r.scheduledAt?.toISOString() ?? null,
    editable: !roundClosed && (sheet?.status ?? "DRAFT") === "DRAFT",
    submittedAt: sheet?.submittedAt?.toISOString() ?? null,
    roundClosed,
    criteria: scheme.criteria.map((c) => ({
      id: c.id,
      name: localized(locale, c.name, c.nameTa),
      description: c.description,
      max: Number(c.maxMarks),
      step: Number(c.step),
    })),
    seats: r.seats.map((s) => {
      const marks: Record<string, number> = {};
      for (const c of scheme.criteria) {
        const v = byKey.get(`${s.id}:${c.id}`);
        if (v !== undefined) marks[c.id] = v;
      }
      return {
        seatId: s.id,
        seatNumber: s.seatNumber,
        indexNumber: s.participation.entry.indexNumber,
        name: personName(locale, s.participation.entry.person),
        attendance: s.attendance,
        marks,
        note: notes[s.id] ?? "",
      };
    }),
  };
}
