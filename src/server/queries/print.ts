import type { Prisma } from "@prisma/client";
import { getRoundLabel } from "@/lib/i18n/round-label-server";
import { db } from "@/lib/db";
import { localized } from "@/lib/i18n/localized";
import type { PrintScope } from "@/lib/pdf/params";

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
  scheduledAt: Date | null;
  criteria: PrintCriterion[];
  /** Judge slots for mark sheets: assigned judges, or blank slots (name null) from the competition default. */
  judges: { slot: number; name: string | null }[];
  seats: PrintSeat[];
};

export type PrintSlipItem = { competition: string; round: string | null; room: string | null; scheduledAt: Date | null; seat: number | null };
export type PrintSlip = { indexNumber: string; name: string; school: string; grade: string; category: string; items: PrintSlipItem[] };

export type PrintContext = { editionName: string; year: number; venue: string | null };

export function personName(locale: string, p: { firstName: string; lastName: string; firstNameTa: string | null; lastNameTa: string | null }) {
  return `${localized(locale, p.firstName, p.firstNameTa)} ${localized(locale, p.lastName, p.lastNameTa)}`.trim();
}

function roundWhere(editionId: string, scope: PrintScope, id?: string): Prisma.RoundWhereInput {
  const inEdition = { ageCategory: { editionId } };
  switch (scope) {
    case "round": return { id, competition: inEdition };
    case "competition": return { competition: { id, ...inEdition } };
    case "category": return { competition: { ageCategoryId: id, ...inEdition } };
    default: return { competition: inEdition };
  }
}

/** Rounds in scope with their seats (seat order), criteria and judges. Rounds without seats are counted in `empty`, not returned. */
export async function getPrintRounds(editionId: string, scope: PrintScope, id: string | undefined, locale: PrintLocale) {
  const roundLabel = await getRoundLabel(locale);
  const edition = await db.edition.findUnique({ where: { id: editionId } });
  if (!edition) return null;
  const rounds = await db.round.findMany({
    where: roundWhere(editionId, scope, id),
    include: {
      room: true,
      judges: { include: { judge: true }, orderBy: { slot: "asc" } },
      schemeOverride: { include: { criteria: { orderBy: { sortOrder: "asc" } } } },
      competition: {
        include: {
          ageCategory: true,
          markingScheme: { include: { criteria: { orderBy: { sortOrder: "asc" } } } },
        },
      },
      seats: {
        orderBy: { seatNumber: "asc" },
        where: { participation: { withdrawn: false, entry: { status: "REGISTERED" } } },
        include: { participation: { include: { entry: { include: { person: true } } } } },
      },
    },
  });
  rounds.sort(
    (a, b) =>
      a.competition.ageCategory.sortOrder - b.competition.ageCategory.sortOrder ||
      a.competition.sortOrder - b.competition.sortOrder ||
      a.sequence - b.sequence,
  );

  const out: PrintRound[] = [];
  let empty = 0;
  for (const r of rounds) {
    if (r.seats.length === 0) { empty++; continue; }
    const scheme = r.schemeOverride ?? r.competition.markingScheme;
    const judges: PrintRound["judges"] = r.judges.length
      ? r.judges.map((j) => ({ slot: j.slot, name: j.judge.title ? `${j.judge.title} ${j.judge.name}` : j.judge.name }))
      : Array.from({ length: Math.max(r.competition.defaultJudges, 1) }, (_, i) => ({ slot: i + 1, name: null }));
    out.push({
      id: r.id,
      editionName: localized(locale, edition.name, edition.nameTa),
      year: edition.year,
      venue: edition.venue,
      category: localized(locale, r.competition.ageCategory.name, r.competition.ageCategory.nameTa),
      competition: localized(locale, r.competition.name, r.competition.nameTa),
      roundLabel: roundLabel(r),
      stage: r.stage,
      room: r.room ? [r.room.name, r.room.building].filter(Boolean).join(", ") : null,
      scheduledAt: r.scheduledAt,
      criteria: scheme.criteria.map((c) => ({ id: c.id, name: localized(locale, c.name, c.nameTa), max: Number(c.maxMarks) })),
      judges,
      seats: r.seats.map((s) => ({
        seat: s.seatNumber,
        indexNumber: s.participation.entry.indexNumber,
        name: personName(locale, s.participation.entry.person),
        school: s.participation.entry.school,
        grade: s.participation.entry.grade,
      })),
    });
  }
  return { context: { editionName: localized(locale, edition.name, edition.nameTa), year: edition.year, venue: edition.venue } satisfies PrintContext, rounds: out, empty };
}

/** One slip per registered participant in scope, listing their competitions with room/time/seat once seated. */
export async function getPrintSlips(editionId: string, scope: PrintScope, id: string | undefined, locale: PrintLocale) {
  const roundLabel = await getRoundLabel(locale);
  const edition = await db.edition.findUnique({ where: { id: editionId } });
  if (!edition) return null;
  const partWhere: Prisma.ParticipationWhereInput =
    scope === "round" ? { seats: { some: { roundId: id } } }
    : scope === "competition" ? { competitionId: id }
    : scope === "category" ? { competition: { ageCategoryId: id } }
    : {};
  const entries = await db.entry.findMany({
    where: { editionId, status: "REGISTERED", participations: { some: { withdrawn: false, ...partWhere } } },
    include: {
      person: true,
      ageCategory: true,
      participations: {
        where: { withdrawn: false, ...partWhere },
        include: {
          competition: true,
          seats: { include: { round: { include: { room: true } } } },
        },
      },
    },
  });
  entries.sort((a, b) => a.ageCategory.sortOrder - b.ageCategory.sortOrder || a.indexSeq - b.indexSeq);
  const slips: PrintSlip[] = entries.map((e) => ({
    indexNumber: e.indexNumber,
    name: personName(locale, e.person),
    school: e.school,
    grade: e.grade,
    category: localized(locale, e.ageCategory.name, e.ageCategory.nameTa),
    items: e.participations
      .sort((a, b) => a.competition.sortOrder - b.competition.sortOrder)
      .map((p) => {
        const seat = [...p.seats].sort((a, b) => a.round.sequence - b.round.sequence)[0];
        return {
          competition: localized(locale, p.competition.name, p.competition.nameTa),
          round: seat ? roundLabel(seat.round) : null,
          room: seat?.round.room ? seat.round.room.name : null,
          scheduledAt: seat?.round.scheduledAt ?? null,
          seat: seat?.seatNumber ?? null,
        };
      }),
  }));
  return { context: { editionName: localized(locale, edition.name, edition.nameTa), year: edition.year, venue: edition.venue } satisfies PrintContext, slips };
}

/** Option lists for the Print center pickers. */
export async function getPrintOptions(editionId: string, locale: PrintLocale) {
  const roundLabel = await getRoundLabel(locale);
  const cats = await db.ageCategory.findMany({
    where: { editionId },
    orderBy: { sortOrder: "asc" },
    include: {
      competitions: {
        orderBy: { sortOrder: "asc" },
        include: { rounds: { orderBy: { sequence: "asc" }, include: { _count: { select: { seats: true } } } } },
      },
    },
  });
  return cats.map((c) => ({
    id: c.id,
    name: localized(locale, c.name, c.nameTa),
    competitions: c.competitions.map((comp) => ({
      id: comp.id,
      name: localized(locale, comp.name, comp.nameTa),
      rounds: comp.rounds.map((r) => ({ id: r.id, label: roundLabel(r), seats: r._count.seats })),
    })),
  }));
}
