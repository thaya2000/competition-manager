import { getRoundLabel } from "@/lib/i18n/round-label-server";
import { db } from "@/lib/db";

export type SeatingRound = {
  id: string;
  label: string;
  stage: "SINGLE" | "HEAT" | "FINAL";
  status: "DRAFT" | "SEATED" | "MARKING" | "LOCKED" | "PUBLISHED";
  competition: { name: string; nameTa: string | null };
  category: { name: string; nameTa: string | null };
  roomId: string | null;
  scheduledAt: string | null;
  seats: number;
  durationMinutes: number;
};
export type SeatingRoom = { id: string; name: string; building: string | null; capacity: number };

/** Rounds and rooms of an edition for the seating screen. Dates are ISO strings (client-safe). */
export async function getSeatingData(editionId: string): Promise<{ rounds: SeatingRound[]; rooms: SeatingRoom[] }> {
  const roundLabel = await getRoundLabel();
  const [rounds, rooms] = await Promise.all([
    db.round.findMany({
      where: { competition: { ageCategory: { editionId } } },
      include: {
        competition: { select: { name: true, nameTa: true, sortOrder: true, ageCategory: { select: { name: true, nameTa: true, sortOrder: true } } } },
        _count: { select: { seats: true } },
      },
    }),
    db.room.findMany({ where: { editionId }, orderBy: [{ building: "asc" }, { name: "asc" }] }),
  ]);
  rounds.sort(
    (a, b) =>
      a.competition.ageCategory.sortOrder - b.competition.ageCategory.sortOrder ||
      a.competition.sortOrder - b.competition.sortOrder ||
      a.sequence - b.sequence,
  );
  return {
    rounds: rounds.map((r) => ({
      id: r.id,
      label: roundLabel(r),
      stage: r.stage,
      status: r.status,
      competition: { name: r.competition.name, nameTa: r.competition.nameTa },
      category: { name: r.competition.ageCategory.name, nameTa: r.competition.ageCategory.nameTa },
      roomId: r.roomId,
      scheduledAt: r.scheduledAt?.toISOString() ?? null,
      seats: r._count.seats,
      durationMinutes: r.durationMinutes,
    })),
    rooms: rooms.map((r) => ({ id: r.id, name: r.name, building: r.building, capacity: r.capacity })),
  };
}
