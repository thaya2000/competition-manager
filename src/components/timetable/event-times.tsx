"use client";

import { useState, useTransition } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { CopyCheck, DoorOpen } from "lucide-react";
import { toast } from "sonner";
import { categoryColour } from "@/components/category-colours";
import { RoomPicker } from "@/components/room-picker";
import { Loaded, useApi } from "@/components/setup/staff-page";
import { guessPerChild, TimeMode } from "@/components/time-mode";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { InfoHint } from "@/components/ui/info-hint";
import { Input } from "@/components/ui/input";
import { roundMinutes } from "@/domain/eventTime";
import { saveEventTimes, type EventTime, type TimetableRoom } from "@/lib/api/timetable";
import { cn } from "@/lib/utils";

type Draft = { minutes: string; perChild: boolean; chosen: boolean; rooms: string[] };

const sameRooms = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

function Editor({ events, rooms, onClose, queryKey }: { rooms: TimetableRoom[]; events: EventTime[]; onClose: () => void; queryKey: string }) {
  const t = useTranslations("timetable.times");
  const c = useTranslations("common");
  const client = useQueryClient();
  const [edits, setEdits] = useState<Record<string, Draft>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [only, setOnly] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const groups = [...new Set(events.map((e) => e.category))];
  const saved = (e: EventTime): Draft => e.minutes
    ? { minutes: String(e.minutes), perChild: e.perChild, chosen: true, rooms: e.roomIds }
    : { minutes: "", perChild: true, chosen: false, rooms: e.roomIds };
  const draft = (e: EventTime) => edits[e.id] ?? saved(e);
  const set = (e: EventTime, patch: Partial<Draft>) => setEdits((all) => {
    const next = { ...(all[e.id] ?? saved(e)), ...patch };
    if (!next.chosen) next.perChild = guessPerChild(next.minutes);
    return { ...all, [e.id]: next };
  });
  const valid = (d: Draft) => d.minutes === "" || (Number.isInteger(Number(d.minutes)) && Number(d.minutes) >= 1 && Number(d.minutes) <= 480);
  const changed = events.filter((e) => {
    const d = edits[e.id];
    return d && (d.minutes !== saved(e).minutes || (d.minutes !== "" && d.perChild !== e.perChild) || !sameRooms(d.rooms, e.roomIds));
  });
  /** The same event in every other age group gets this time too. */
  const copy = (from: EventTime) => {
    const d = draft(from);
    setEdits((all) => ({ ...all, ...Object.fromEntries(events.filter((e) => e.name === from.name).map((e) => [e.id, d])) }));
    toast.success(t("copied", { name: from.name }));
  };
  const save = () =>
    start(async () => {
      setFailed(false);
      const res = await saveEventTimes(changed.map((e) => ({ competitionId: e.id, minutes: draft(e).minutes === "" ? null : Number(draft(e).minutes), perChild: draft(e).perChild, roomIds: draft(e).rooms })));
      if (!res.ok) return setFailed(true);
      await client.invalidateQueries({ queryKey: [queryKey] });
      toast.success(t("saved"));
      onClose();
    });

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !pending && onClose()}
      title={<span className="flex items-center gap-2">{t("title")}<InfoHint>{t("hint")}</InfoHint></span>}
      size="lg"
      footer={
        <>
          <Button variant="secondary" className="min-h-11" disabled={pending} onClick={onClose}>{c("cancel")}</Button>
          <Button className="min-h-11" loading={pending} disabled={!changed.length || !changed.every((e) => valid(draft(e)))} onClick={save}>
            {changed.length ? t("saveCount", { count: changed.length }) : c("save")}
          </Button>
        </>
      }
    >
      {events.length === 0 && <p className="py-6 text-center text-sm text-muted">{t("none")}</p>}
      {groups.length > 1 && (
        <div role="group" aria-label={t("groups")} className="mac-scroll -mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
          {[null, ...groups].map((g) => (
            <button key={g ?? ""} type="button" aria-pressed={only === g} onClick={() => setOnly(g)}
              className={cn("press min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold", only === g ? "border-transparent bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white" : "border-border bg-card")}>
              {g ?? t("all")}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-4">
        {groups.filter((g) => !only || g === only).map((g) => (
          <section key={g}>
            <h3 className="mb-1.5 flex items-center gap-2 text-sm font-bold"><span aria-hidden className="size-3 rounded-full" style={{ background: categoryColour(groups, g) }} />{g}</h3>
            <ul className="space-y-2">
              {events.filter((e) => e.category === g).map((e) => {
                const d = draft(e);
                const length = d.minutes && valid(d) ? roundMinutes(Number(d.minutes), d.perChild, e.children) : null;
                return (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[16px] border border-border bg-card p-2.5 shadow-sm">
                    <div className="min-w-0 basis-full sm:basis-0 sm:grow">
                      <p className="truncate text-sm font-bold">{e.name}</p>
                      <p className="nums text-xs text-muted">
                        {t("children", { count: e.children })}
                        {length ? <span className="font-bold text-primary"> → {t("length", { hours: Math.floor(length / 60), minutes: length % 60 })}</span> : null}
                      </p>
                    </div>
                    <Button variant="ghost" className={cn("min-h-11 rounded-full px-3 text-xs font-semibold", d.rooms.length > 0 && "bg-primary-soft text-primary")}
                      aria-expanded={open === e.id} aria-label={t("roomsFor", { name: e.name })} onClick={() => setOpen(open === e.id ? null : e.id)}>
                      <DoorOpen className="size-4" aria-hidden />
                      {d.rooms.length ? t("roomCount", { count: d.rooms.length }) : c("anyRoom")}
                    </Button>
                    <TimeMode perChild={d.perChild} label={e.name} onPick={(perChild) => set(e, { perChild, chosen: true })} />
                    <label className="flex items-center gap-1.5 text-xs text-muted">
                      <Input type="number" inputMode="numeric" min={1} max={480} placeholder="–" aria-label={t("minutesFor", { name: e.name })} aria-invalid={!valid(d)}
                        className="nums h-11 w-16 text-center text-base font-bold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" value={d.minutes} onChange={(ev) => set(e, { minutes: ev.target.value })} />
                      {t("unit")}
                    </label>
                    {events.some((x) => x.id !== e.id && x.name === e.name) && (
                      <Button variant="ghost" size="icon" className="size-11" disabled={(!d.minutes && !d.rooms.length) || !valid(d)} aria-label={t("copy")} title={t("copy")} onClick={() => copy(e)}><CopyCheck aria-hidden /></Button>
                    )}
                    {open === e.id && <div className="basis-full"><RoomPicker rooms={rooms} value={d.rooms} label={t("roomsFor", { name: e.name })} onChange={(ids) => set(e, { rooms: ids })} /></div>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {failed && <p role="alert" className="mt-3 text-sm text-danger">{t("failed")}</p>}
    </Dialog>
  );
}

export function EventTimesDialog({ editionId, locale, timetableKey, onClose }: { editionId: string; locale: string; timetableKey: string; onClose: () => void }) {
  const t = useTranslations("timetable.times");
  const query = useApi<{ events: EventTime[]; rooms: TimetableRoom[] }>(`/api/timetable/event-times?editionId=${editionId}&locale=${locale}`);
  if (query.data) return <Editor events={query.data.events} rooms={query.data.rooms} queryKey={timetableKey} onClose={onClose} />;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t("title")} size="lg">
      <Loaded query={query}>{() => null}</Loaded>
    </Dialog>
  );
}
