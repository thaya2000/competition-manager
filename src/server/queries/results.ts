import { computeAdvancement, judgeTotal, rank, winners } from "@/domain";
import { getRoundLabel } from "@/lib/i18n/round-label-server";
import { db } from "@/lib/db";
import { localized } from "@/lib/i18n/localized";

export type ResultCompetition = {
  id: string;
  name: string;
  category: string;
  categorySort: number;
  sortOrder: number;
  rounds: { id: string; label: string; stage: string; status: string; approved: boolean; needsReview: boolean }[];
};

/** All competitions of an edition with their rounds' state, for the /results list. */
export async function listResultCompetitions(editionId: string, locale: string): Promise<ResultCompetition[]> {
  const roundLabel = await getRoundLabel();
  const comps = await db.competition.findMany({
    where: { ageCategory: { editionId } },
    include: { ageCategory: true, rounds: { orderBy: { sequence: "asc" } } },
  });
  return comps
    .map((c) => ({
      id: c.id,
      name: localized(locale, c.name, c.nameTa),
      category: localized(locale, c.ageCategory.name, c.ageCategory.nameTa),
      categorySort: c.ageCategory.sortOrder,
      sortOrder: c.sortOrder,
      rounds: c.rounds.map((r) => ({ id: r.id, label: roundLabel(r), stage: r.stage, status: r.status, approved: !!r.approvedAt, needsReview: r.needsReview })),
    }))
    .sort((a, b) => a.categorySort - b.categorySort || a.sortOrder - b.sortOrder);
}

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

export async function getCompetitionResults(competitionId: string, locale: string): Promise<CompetitionResults | null> {
  const roundLabel = await getRoundLabel();
  const comp = await db.competition.findUnique({
    where: { id: competitionId },
    include: {
      ageCategory: { include: { edition: true } },
      rounds: {
        orderBy: { sequence: "asc" },
        include: {
          judges: { include: { judge: true }, orderBy: { slot: "asc" } },
          sheets: { where: { status: "SUBMITTED" }, include: { marks: true } },
          seats: {
            orderBy: { seatNumber: "asc" },
            include: { result: true, participation: { include: { entry: { include: { person: true } } } } },
          },
        },
      },
    },
  });
  if (!comp) return null;
  const mode = comp.ageCategory.edition.rankingMode;

  const printed = await db.certificate.count({
    where: { participation: { competitionId }, kind: "WINNER", printCount: { gt: 0 } },
  });

  const rounds: RoundResultsView[] = comp.rounds.map((r) => {
    const submittedBy = new Map(r.sheets.map((s) => [s.judgeId, s]));
    const totals = (seatId: string, judgeId: string): number | null => {
      const sheet = submittedBy.get(judgeId);
      if (!sheet) return null;
      const vals = sheet.marks.filter((m) => m.seatId === seatId).map((m) => Number(m.value));
      return vals.length ? judgeTotal(vals) : null;
    };
    const base = r.seats.map((s) => ({
      seat: s,
      present: s.attendance === "PRESENT",
      score: s.result ? Number(s.result.average) : null,
    }));
    const ranked = rank(base.map((b) => ({ id: b.seat.id, score: b.score, present: b.present })), mode);
    const placeOf = new Map(ranked.map((x) => [x.id, x.place]));
    const win = r.stage === "HEAT" ? [] : winners(ranked, comp.winnerPlaces);
    const winIds = new Set(win.map((w) => w.id));

    let advanceNotice: RoundResultsView["advanceNotice"] = null;
    const advancing = new Set<string>();
    const tied = new Set<string>();
    if (r.stage === "HEAT" && r.advanceCount) {
      const res = computeAdvancement(
        [{ heat: r.id, entries: base.map((b) => ({ id: b.seat.id, score: b.score, present: b.present })) }],
        r.advanceCount,
      );
      for (const a of res.advancing) advancing.add(a.id);
      const n = res.notices[0];
      if (n) {
        advanceNotice = { actual: n.actual, advanceCount: n.advanceCount, extra: n.extra, score: n.score };
        for (const a of res.advancing) if (a.score === n.score) tied.add(a.id);
      }
    }

    const rows: ResultRow[] = base.map((b) => {
      const p = b.seat.participation.entry.person;
      const first = localized(locale, p.firstName, p.firstNameTa);
      const last = localized(locale, p.lastName, p.lastNameTa);
      return {
        seatId: b.seat.id,
        participationId: b.seat.participationId,
        place: placeOf.get(b.seat.id) ?? null,
        indexNumber: b.seat.participation.entry.indexNumber,
        name: `${first} ${last}`.trim(),
        school: b.seat.participation.entry.school,
        present: b.present,
        attendance: b.seat.attendance,
        judgeTotals: r.judges.map((j) => totals(b.seat.id, j.judgeId)),
        average: b.score,
        advances: advancing.has(b.seat.id),
        tieAdvance: tied.has(b.seat.id),
        winner: winIds.has(b.seat.id),
      };
    });
    rows.sort((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9) || a.name.localeCompare(b.name));

    return {
      id: r.id, label: roundLabel(r), stage: r.stage, status: r.status, needsReview: r.needsReview, lockReason: r.lockReason,
      approved: !!r.approvedAt,
      judges: r.judges.map((j) => ({ slot: j.slot, name: j.judge.name, submitted: submittedBy.has(j.judgeId) })),
      rows, advanceCount: r.advanceCount, advanceNotice,
      winnerPlaces: comp.winnerPlaces, winnerCount: win.length, printedCertificates: printed,
    };
  });

  return {
    id: comp.id,
    name: localized(locale, comp.name, comp.nameTa),
    category: localized(locale, comp.ageCategory.name, comp.ageCategory.nameTa),
    winnerPlaces: comp.winnerPlaces,
    publicEnabled: comp.ageCategory.edition.publicResultsEnabled,
    rounds,
  };
}
