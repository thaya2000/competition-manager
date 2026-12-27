"use client";

import { useState, useTransition } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Coffee, Plus, Sun, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { saveDayPlan, type DayPlan } from "@/lib/api/timetable";

/** When each day starts and ends, and the breaks everyone takes. Nothing is scheduled over a break. */
export function DayPlanDialog({ plan, queryKey, onClose }: { plan: DayPlan; queryKey: string; onClose: () => void }) {
  const t = useTranslations("timetable.day");
  const c = useTranslations("common");
  const client = useQueryClient();
  const [value, setValue] = useState(plan);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const set = (patch: Partial<DayPlan>) => setValue((v) => ({ ...v, ...patch }));
  const edit = (i: number, patch: Partial<DayPlan["breaks"][number]>) => set({ breaks: value.breaks.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  const ready = value.start < value.end && value.breaks.every((b) => b.start && b.end && b.start < b.end);
  const add = (name: string, from: string, until: string) => set({ breaks: [...value.breaks, { name, start: from, end: until }] });
  const quick = [
    { name: t("tea"), start: "10:30", end: "10:45" },
    { name: t("lunch"), start: "12:00", end: "13:00" },
  ].filter((q) => !value.breaks.some((b) => b.name === q.name));
  const save = () =>
    start(async () => {
      setFailed(false);
      const res = await saveDayPlan(value);
      if (!res.ok) return setFailed(true);
      await client.invalidateQueries({ queryKey: [queryKey] });
      toast.success(t("saved"));
      onClose();
    });
  const card = "rounded-[16px] border border-border bg-card p-3 shadow-sm";
  const time = "nums h-11 w-full min-w-0 text-base";
  const chip = "press flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-sm font-semibold";
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !pending && onClose()}
      title={t("title")}
      footer={
        <>
          <Button variant="secondary" className="min-h-11" disabled={pending} onClick={onClose}>{c("cancel")}</Button>
          <Button className="min-h-11" loading={pending} disabled={!ready} onClick={save}>{c("save")}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <section className={card}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold"><Sun className="size-4 text-primary" aria-hidden />{t("hours")}</h3>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted">{t("starts")}<Input type="time" className={time} value={value.start} onChange={(e) => set({ start: e.target.value })} /></label>
            <label className="text-xs text-muted">{t("ends")}<Input type="time" className={time} value={value.end} onChange={(e) => set({ end: e.target.value })} /></label>
          </div>
        </section>
        <section className={card}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold"><Coffee className="size-4 text-primary" aria-hidden />{t("breaks")}</h3>
          {value.breaks.length === 0 && <p className="mb-2 text-sm text-muted">{t("none")}</p>}
          <ul className="mb-2 space-y-2">
            {value.breaks.map((b, i) => (
              <li key={i} className="grid grid-cols-[1fr_2.75rem] items-center gap-2">
                <Input aria-label={t("name")} placeholder={t("name")} maxLength={40} className="h-11 min-w-0 text-base" value={b.name} onChange={(e) => edit(i, { name: e.target.value })} />
                <Button variant="ghost" size="icon" className="size-11" aria-label={t("remove")} onClick={() => set({ breaks: value.breaks.filter((_, j) => j !== i) })}><Trash2 aria-hidden /></Button>
                <div className="col-span-full grid grid-cols-2 gap-2 border-b border-border pb-2">
                  <Input type="time" aria-label={t("from")} aria-invalid={b.start >= b.end} className={time} value={b.start} onChange={(e) => edit(i, { start: e.target.value })} />
                  <Input type="time" aria-label={t("until")} aria-invalid={b.start >= b.end} className={time} value={b.end} onChange={(e) => edit(i, { end: e.target.value })} />
                </div>
              </li>
            ))}
          </ul>
          {value.breaks.length < 10 && (
            <div className="flex flex-wrap gap-2">
              {quick.map((q) => (
                <button key={q.name} type="button" className={chip} onClick={() => add(q.name, q.start, q.end)}><Plus className="size-4 text-primary" aria-hidden />{q.name}</button>
              ))}
              <button type="button" className={chip} onClick={() => add("", "15:00", "15:15")}><Plus className="size-4 text-primary" aria-hidden />{t("add")}</button>
            </div>
          )}
        </section>
        {failed && <p role="alert" className="text-sm text-danger">{t("failed")}</p>}
      </div>
    </Dialog>
  );
}
