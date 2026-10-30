import { getRoundLabel } from "@/lib/i18n/round-label-server";
import { db } from "@/lib/db";
import { computeAdvancement } from "@/domain";

/** Bilingual text; the client picks with localized(). */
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

export const eventTz = () => process.env.TZ_EVENT ?? "Asia/Colombo";

const ymd = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

const FINAL_STAGES = ["SINGLE", "FINAL"] as const;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

type PersonName = { firstName: string; lastName: string; firstNameTa: string | null; lastNameTa: string | null };
function personName(p: PersonName): L {
  const ta = p.firstNameTa || p.lastNameTa ? `${p.firstNameTa || p.firstName} ${p.lastNameTa || p.lastName}`.trim() : null;
  return { en: `${p.firstName} ${p.lastName}`.trim(), ta };
}

/** Latest published single/final rounds with their approved winners. Scores only when asked (never for the public). */
export async function publishedResults(
  editionId: string,
  opts: { limit: number; scores: boolean; order: "recent" | "program" },
): Promise<ResultCard[]> {
  const rounds = await db.round.findMany({
    where: { status: "PUBLISHED", stage: { in: [...FINAL_STAGES] }, competition: { ageCategory: { editionId } } },
    orderBy: { publishedAt: { sort: "desc", nulls: "last" } },
    take: opts.limit,
    include: {
      competition: { include: { ageCategory: true } },
      seats: {
        where: { participation: { award: { isNot: null } } },
        include: { result: true, participation: { include: { award: true, entry: { include: { person: true } } } } },
      },
    },
  });
  if (opts.order === "program") {
    rounds.sort(
      (a, b) =>
        a.competition.ageCategory.sortOrder - b.competition.ageCategory.sortOrder || a.competition.sortOrder - b.competition.sortOrder,
    );
  }
  return rounds
    .map((r) => ({
      roundId: r.id,
      competition: { en: r.competition.name, ta: r.competition.nameTa },
      category: { en: r.competition.ageCategory.name, ta: r.competition.ageCategory.nameTa },
      publishedAt: r.publishedAt?.toISOString() ?? null,
      places: r.seats
        .filter((s) => s.participation.award)
        .map((s) => ({
          place: s.participation.award!.place,
          name: personName(s.participation.entry.person),
          school: s.participation.entry.school,
          score: opts.scores ? num(s.result?.average) : null,
        }))
        .sort((a, b) => a.place - b.place),
    }))
    .filter((c) => c.places.length > 0);
}

type EditionLike = {
  id: string;
  year: number;
  name: string;
  nameTa: string | null;
  venue: string | null;
  logoUrl: string | null;
  publicResultsEnabled: boolean;
};

export async function getBoardSnapshot(edition: EditionLike): Promise<BoardSnapshot> {
  return {
    generatedAt: new Date().toISOString(),
    tz: eventTz(),
    publicResultsEnabled: edition.publicResultsEnabled,
    edition: { year: edition.year, name: { en: edition.name, ta: edition.nameTa }, venue: edition.venue, logoUrl: edition.logoUrl },
    competitions: await publishedResults(edition.id, { limit: 80, scores: false, order: "program" }),
  };
}

export async function getDashboardSnapshot(
  edition: Pick<EditionLike, "id" | "year" | "name" | "nameTa" | "publicResultsEnabled">,
  opts: { canApprove: boolean },
): Promise<DashboardSnapshot> {
  const tz = eventTz();
  const roundLabel = await getRoundLabel();
  const editionId = edition.id;
  const today = ymd(new Date(), tz);

  const [entries, categories, participations, competitions, judgesActive, enrolled, rounds, certs, live, dupGroups] = await Promise.all([
    db.entry.findMany({ where: { editionId, status: "REGISTERED" }, select: { createdAt: true, ageCategoryId: true } }),
    db.ageCategory.findMany({ where: { editionId }, orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true, nameTa: true } }),
    db.participation.count({ where: { withdrawn: false, entry: { editionId, status: "REGISTERED" } } }),
    db.competition.count({ where: { ageCategory: { editionId } } }),
    db.judge.count({ where: { editionId, assignments: { some: { round: { status: "MARKING" } } } } }),
    db.entry.count({ where: { editionId, status: "REGISTERED", participations: { some: { withdrawn: false } } } }),
    db.round.findMany({
      where: { competition: { ageCategory: { editionId } } },
      select: {
        id: true,
        competitionId: true,
        stage: true,
        sequence: true,
        status: true,
        scheduledAt: true,
        advanceCount: true,
        competition: {
          select: { name: true, nameTa: true, defaultJudges: true, advancePerHeat: true, ageCategory: { select: { name: true, nameTa: true } } },
        },
        room: { select: { name: true, capacity: true } },
        _count: { select: { judges: true, seats: true } },
        sheets: { where: { status: "SUBMITTED" }, select: { id: true } },
      },
    }),
    db.certificate.findMany({ where: { entry: { editionId } }, select: { kind: true, printCount: true } }),
    publishedResults(editionId, { limit: 12, scores: true, order: "recent" }),
    db.person.groupBy({
      by: ["firstNameNorm", "lastNameNorm", "dateOfBirth"],
      where: { entries: { some: { editionId } } },
      having: { id: { _count: { gt: 1 } } },
      _count: { id: true },
    }),
  ]);

  // Registrations: per category and cumulative over time.
  const byCategory = new Map<string, number>();
  const daily = new Map<string, number>();
  let registeredToday = 0;
  for (const e of entries) {
    byCategory.set(e.ageCategoryId, (byCategory.get(e.ageCategoryId) ?? 0) + 1);
    const d = ymd(e.createdAt, tz);
    daily.set(d, (daily.get(d) ?? 0) + 1);
    if (d === today) registeredToday++;
  }
  const overTime: DashboardSnapshot["charts"]["overTime"] = [];
  if (daily.size > 0) {
    const days = [...daily.keys()].sort();
    const last = days[days.length - 1] > today ? days[days.length - 1] : today;
    const cur = new Date(`${days[0]}T00:00:00Z`);
    const end = new Date(`${last}T00:00:00Z`);
    let total = 0;
    for (; cur <= end; cur.setUTCDate(cur.getUTCDate() + 1)) {
      const key = cur.toISOString().slice(0, 10);
      const count = daily.get(key) ?? 0;
      total += count;
      overTime.push({ date: key, count, total });
    }
  }

  // Pipeline.
  const finals = rounds.filter((r) => (FINAL_STAGES as readonly string[]).includes(r.stage));
  const compsWithRounds = new Set(rounds.map((r) => r.competitionId));
  const compsPlanned = new Set(rounds.filter((r) => r.status !== "DRAFT").map((r) => r.competitionId));
  const compsPublished = new Set(finals.filter((r) => r.status === "PUBLISHED").map((r) => r.competitionId));
  const printed = certs.filter((c) => c.printCount > 0).length;

  // Marking table + alerts.
  const rowOf = (r: (typeof rounds)[number]): MarkingRow => ({
    id: r.id,
    competition: { en: r.competition.name, ta: r.competition.nameTa },
    category: { en: r.competition.ageCategory.name, ta: r.competition.ageCategory.nameTa },
    label: roundLabel(r),
    status: r.status,
    room: r.room?.name ?? null,
    scheduledAt: r.scheduledAt?.toISOString() ?? null,
    judgesAssigned: r._count.judges,
    judgesExpected: r.competition.defaultJudges,
    submitted: r.sheets.length,
    seats: r._count.seats,
  });
  const order: Record<string, number> = { MARKING: 0, SEATED: 1, LOCKED: 2 };
  const marking = rounds
    .filter((r) => r.status in order)
    .sort((a, b) => order[a.status] - order[b.status] || (a.scheduledAt?.getTime() ?? Infinity) - (b.scheduledAt?.getTime() ?? Infinity))
    .slice(0, 40)
    .map(rowOf);

  const roundName = (r: (typeof rounds)[number]) => `${r.competition.name} · ${roundLabel(r)}`;
  const alerts: AlertGroup[] = [];

  const missing = rounds.filter((r) => (r.status === "SEATED" || r.status === "MARKING") && r._count.judges < r.competition.defaultJudges);
  if (missing.length)
    alerts.push({
      kind: "missingJudges",
      href: "/competition/judges",
      items: missing.map((r) => ({ key: r.id, label: roundName(r), values: { assigned: r._count.judges, expected: r.competition.defaultJudges } })),
    });

  const over = rounds.filter((r) => r.room && r.status !== "PUBLISHED" && r.status !== "LOCKED" && r._count.seats > r.room.capacity);
  if (over.length)
    alerts.push({
      kind: "overCapacity",
      href: "/competition/seating",
      items: over.map((r) => ({ key: r.id, label: roundName(r), values: { seats: r._count.seats, room: r.room!.name, capacity: r.room!.capacity } })),
    });

  // Ties at the cut-off: locked heats where the advance count splits equal scores.
  const heats = rounds.filter((r) => r.stage === "HEAT" && r.status === "LOCKED" && (r.advanceCount ?? r.competition.advancePerHeat));
  if (heats.length) {
    const seats = await db.roundSeat.findMany({
      where: { roundId: { in: heats.map((h) => h.id) } },
      select: { roundId: true, attendance: true, result: { select: { average: true } } },
    });
    const { notices } = computeAdvancement(
      heats.map((h) => ({
        heat: h.id,
        advanceCount: h.advanceCount ?? h.competition.advancePerHeat ?? 0,
        entries: seats
          .filter((s) => s.roundId === h.id)
          .map((s, i) => ({ id: `${h.id}:${i}`, score: num(s.result?.average), present: s.attendance === "PRESENT" })),
      })),
      0,
    );
    const ties = notices.map((n) => {
      const h = heats.find((x) => x.id === n.heat)!;
      return { key: h.id, label: roundName(h), values: { extra: n.extra, score: n.score.toFixed(2) } };
    });
    if (ties.length) alerts.push({ kind: "ties", href: "/competition/rounds", items: ties });
  }

  if (dupGroups.length)
    alerts.push({
      kind: "duplicates",
      href: "/registration/people",
      items: dupGroups.slice(0, 8).map((g) => ({
        key: `${g.firstNameNorm}|${g.lastNameNorm}|${g.dateOfBirth.toISOString()}`,
        label: `${g.firstNameNorm} ${g.lastNameNorm}`,
        values: { count: g._count.id },
      })),
    });

  return {
    generatedAt: new Date().toISOString(),
    tz,
    canApprove: opts.canApprove,
    edition: { id: editionId, year: edition.year, name: { en: edition.name, ta: edition.nameTa }, publicResultsEnabled: edition.publicResultsEnabled },
    stats: { registered: entries.length, registeredToday, participations, competitions, judgesActive },
    pipeline: {
      registration: { done: enrolled, total: entries.length },
      planning: { done: compsPlanned.size, total: competitions },
      marking: { done: rounds.filter((r) => r.status === "LOCKED" || r.status === "PUBLISHED").length, total: rounds.length },
      results: { done: compsPublished.size, total: compsWithRounds.size },
      certificates: { done: printed, total: certs.length },
    },
    live,
    awaiting: opts.canApprove
      ? finals
          .filter((r) => r.status === "LOCKED")
          .map((r) => ({
            roundId: r.id,
            competition: { en: r.competition.name, ta: r.competition.nameTa },
            category: { en: r.competition.ageCategory.name, ta: r.competition.ageCategory.nameTa },
            label: roundLabel(r),
            participants: r._count.seats,
          }))
      : [],
    marking,
    charts: {
      perCategory: categories.map((c) => ({ code: c.code, name: { en: c.name, ta: c.nameTa }, count: byCategory.get(c.id) ?? 0 })),
      overTime,
    },
    certificates: (["WINNER", "PARTICIPATION"] as const).map((kind) => ({
      kind,
      generated: certs.filter((c) => c.kind === kind).length,
      printed: certs.filter((c) => c.kind === kind && c.printCount > 0).length,
    })),
    alerts,
  };
}
