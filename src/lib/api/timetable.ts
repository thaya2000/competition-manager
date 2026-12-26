import { apiPost, type Failure } from "./client";

export type TimetableRoom = {
  id: string;
  name: string;
  building: string | null;
  capacity: number;
  blocks: { id: string; startsAt: string; endsAt: string; note: string | null }[];
};
export type TimetableRound = {
  id: string;
  competition: string;
  category: string;
  label: string;
  status: string;
  movable: boolean;
  estimated: boolean;
  participants: number;
  durationMinutes: number;
  roomId: string | null;
  startsAt: string | null;
};
export type TimetableWarning = {
  type: "capacity" | "blocked" | "outsideHours" | "roomClash" | "childClash" | "judgeClash" | "beforeHeats";
  roundId: string;
  otherRoundId?: string;
  children?: number;
};
export type Timetable = {
  rooms: TimetableRoom[];
  rounds: TimetableRound[];
  warnings: TimetableWarning[];
  unplanned: number;
  waiting: {
    totalMinutes: number;
    childrenWaiting: number;
    byCategory: { id: string; name: string; children: number; totalMinutes: number; averageMinutes: number; longestMinutes: number }[];
  };
};

export type EventTime = { id: string; name: string; category: string; minutes: number | null; perChild: boolean; children: number };
export const saveEventTimes = (items: { competitionId: string; minutes: number | null; perChild: boolean }[]) => apiPost("/api/timetable/set-event-times", { items });

export type GenerateInput = { days: { date: string; start: string; end: string }[]; priorityCategoryIds: string[]; gapMinutes: number; apply: boolean };

/** Times are wall-clock "YYYY-MM-DDTHH:mm" in the event's time zone. */
export const addRoomBlock = (input: { roomId: string; startsAt: string; endsAt: string; note: string }) => apiPost("/api/timetable/add-room-block", input);
export const deleteRoomBlock = (input: { id: string }) => apiPost("/api/timetable/delete-room-block", input);
export const generateTimetable = (input: GenerateInput): Promise<(Timetable & { ok: true; unplaced: string[] }) | Failure> =>
  apiPost<Timetable & { ok: true; unplaced: string[] }>("/api/timetable/generate", input);
