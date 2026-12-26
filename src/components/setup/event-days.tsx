"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/input";
import { addDays } from "@/domain/calendar";
import { datesBetween } from "@/domain/timetableView";

/** As many days as the timetable generator can plan. */
const MAX_DAYS = 14;

/**
 * First day, number of days and last day, kept in step: changing the number moves the last day.
 * Renders three cells of the surrounding grid and a line naming each day.
 */
export function EventDays({ startDate, endDate, errors, invalid }: {
  startDate: string;
  endDate: string;
  errors: { startDate?: string; endDate?: string };
  invalid: { startDate: boolean; endDate: boolean };
}) {
  const t = useTranslations("setup.basics");
  const format = useFormatter();
  const [start, setStart] = useState(startDate);
  const [end, setEnd] = useState(endDate);
  const dates = start ? datesBetween(start, end && end >= start ? end : start) : [];
  const count = dates.length;
  /** A new first day keeps the number of days. */
  const moveStart = (next: string) => {
    setStart(next);
    if (next) setEnd(addDays(next, Math.max(1, count) - 1));
  };
  const step = "press flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary pointer-coarse:size-11 disabled:opacity-40";

  return (
    <>
      <Field label={t("startDate")} htmlFor="startDate" error={errors.startDate}>
        <DateField id="startDate" name="startDate" value={start} onValueChange={moveStart} aria-invalid={invalid.startDate} />
      </Field>
      <div>
        <p id="days-label" className="mb-1.5 flex min-h-6 items-center text-sm font-medium">{t("days")}</p>
        <div role="group" aria-labelledby="days-label" className="flex items-center gap-2">
          <button type="button" className={step} aria-label={t("fewerDays")} disabled={count <= 1} onClick={() => setEnd(addDays(start, count - 2))}><Minus className="size-4" aria-hidden /></button>
          <output aria-live="polite" className="nums w-7 text-center text-lg font-bold">{count || "–"}</output>
          <button type="button" className={step} aria-label={t("moreDays")} disabled={!count || count >= MAX_DAYS} onClick={() => setEnd(addDays(start, count))}><Plus className="size-4" aria-hidden /></button>
        </div>
      </div>
      <Field label={t("endDate")} htmlFor="endDate" error={errors.endDate}>
        <DateField id="endDate" name="endDate" value={end} min={start || undefined} onValueChange={setEnd} aria-invalid={invalid.endDate} aria-describedby={errors.endDate ? "endDate-error" : undefined} />
      </Field>
      {/* The line keeps its height, so nothing below it jumps when dates are picked. */}
      <ul aria-label={t("days")} className="mac-scroll col-span-full flex h-8 items-center gap-2 overflow-x-auto">
        {dates.map((d, i) => (
          <li key={d} className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card py-0.5 pl-0.5 pr-3 text-xs font-semibold shadow-sm">
            <span className="nums flex size-6 items-center justify-center rounded-full bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white">{i + 1}</span>
            {format.dateTime(new Date(`${d}T12:00:00Z`), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
          </li>
        ))}
        {!count && <li className="text-xs text-muted">{t("noDays")}</li>}
      </ul>
    </>
  );
}
