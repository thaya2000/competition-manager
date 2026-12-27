import { apiPost, type Failure } from "./client";

export type TimetableRoom = {
  id: string;
  name: string;
  building: string | null;
  capacity: number;
  blocks: { id: string; startsAt: string; endsAt: string; note: string | null }[];
};
export type DayPlan = { start: string; end: string; breaks: { name: string; start: string; end: string }[] };
export const saveDayPlan = (plan: DayPlan) => apiPost("/api/timetable/set-day-plan", plan);
export type TimetableRound = {
  id: string;
  /** rooms the event may use; empty = any */
  allowedRoomIds: string[];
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
  type: "overBreak" | "heatsApart" | "wrongRoom" | "capacity" | "blocked" | "outsideHours" | "roomClash" | "childClash" | "judgeClash" | "beforeHeats";
  roundId: string;
  otherRoundId?: string;
  children?: number;
};
export type Timetable = {
  dayPlan: DayPlan;
  rooms: TimetableRoom[];
  rounds: TimetableRound[];
  warnings: TimetableWarning[];
  waiting: {
    totalMinutes: number;
    childrenWaiting: number;
    byCategory: { id: string; name: string; children: number; totalMinutes: number; averageMinutes: number; longestMinutes: number }[];
  };
};

export type EventTime = { id: string; name: string; category: string; minutes: number; perChild: boolean; children: number; roomIds: string[] };
export const saveEventTimes = (items: { competitionId: string; minutes: number | null; perChild: boolean; roomIds: string[] }[]) => apiPost("/api/timetable/set-event-times", { items });

export type GenerateInput = { days: { date: string; start: string; end: string }[]; priorityCategoryIds: string[]; gapMinutes: number; apply: boolean };

/** Times are wall-clock "YYYY-MM-DDTHH:mm" in the event's time zone. */
export const addRoomBlock = (input: { roomId: string; startsAt: string; endsAt: string; note: string }) => apiPost("/api/timetable/add-room-block", input);
export const deleteRoomBlock = (input: { id: string }) => apiPost("/api/timetable/delete-room-block", input);
export const generateTimetable = (input: GenerateInput): Promise<(Timetable & { ok: true; unplaced: string[] }) | Failure> =>
  apiPost<Timetable & { ok: true; unplaced: string[] }>("/api/timetable/generate", input);
