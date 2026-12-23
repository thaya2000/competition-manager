"use client";

import * as React from "react";
import * as P from "@radix-ui/react-popover";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { monthCells, typedDate, shiftMonth, showDate, toIso } from "@/domain/calendar";
import { todayIso } from "@/domain/import/dates";
import { cn } from "@/lib/utils";
import { Select } from "./input";
import "./overlay.css";

/**
 * A date you can type (dd/mm/yyyy) or pick. The value is yyyy-mm-dd; with `name` it is posted with the form.
 *   <DateField id="startDate" name="startDate" defaultValue={iso} />
 *   <DateField id="dob" value={dob} onValueChange={setDob} max={todayIso()} />
 */
export function DateField({
  id, name, value, defaultValue = "", onValueChange, min, max, className,
  "aria-invalid": invalid, "aria-describedby": describedBy, "aria-required": required,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (iso: string) => void;
  min?: string;
  max?: string;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-required"?: boolean;
}) {
  const t = useTranslations("ui.date");
  const locale = useLocale() === "ta" ? "ta-LK" : "en-GB";
  const [own, setOwn] = React.useState(defaultValue);
  const iso = value ?? own;
  const [text, setText] = React.useState(showDate(iso));
  const [open, setOpen] = React.useState(false);
  const [view, setView] = React.useState({ y: 2000, m: 1 });
  const box = React.useRef<HTMLInputElement>(null);
  const allowed = (d: string) => (!min || d >= min) && (!max || d <= max);

  // Follow a value changed from outside, without overwriting a half-typed one.
  const [seen, setSeen] = React.useState(iso);
  if (seen !== iso) {
    setSeen(iso);
    const typed = typedDate(text);
    if (iso !== (typed ? toIso(typed) : "")) setText(showDate(iso));
  }

  const commit = (next: string) => {
    setOwn(next);
    setSeen(next);
    onValueChange?.(next);
  };
  const type = (raw: string) => {
    setText(raw);
    const p = typedDate(raw);
    const next = p && allowed(toIso(p)) ? toIso(p) : "";
    box.current?.setCustomValidity(raw.trim() && !next ? t("invalid") : "");
    commit(next);
  };
  const pick = (next: string) => {
    box.current?.setCustomValidity("");
    setText(showDate(next));
    commit(next);
    setOpen(false);
  };
  const onOpen = (o: boolean) => {
    if (o) {
      const at = typedDate(iso) ?? typedDate(todayIso())!;
      setView({ y: at.y, m: at.m });
    }
    setOpen(o);
  };

  const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
  const month = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const full = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" });
  const thisYear = +todayIso().slice(0, 4);
  const first = min ? +min.slice(0, 4) : thisYear - 100;
  const last = max ? +max.slice(0, 4) : thisYear + 10;
  const move = (by: number) => setView((v) => shiftMonth(v.y, v.m, by));
  const arrow = "press flex size-9 shrink-0 items-center justify-center rounded-full text-muted pointer-coarse:size-11 [@media(hover:hover)]:hover:bg-primary-soft";

  return (
    <P.Root open={open} onOpenChange={onOpen}>
      <P.Anchor asChild>
        <div className={cn("relative", className)}>
          <input
            ref={box}
            id={id}
            inputMode="numeric"
            autoComplete="off"
            placeholder={t("placeholder")}
            value={text}
            onChange={(e) => type(e.target.value)}
            onBlur={() => iso && setText(showDate(iso))}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            aria-required={required}
            className="nums h-10 w-full rounded-[8px] border border-border bg-card pl-3 pr-11 text-base shadow-sm placeholder:text-muted/60 focus-visible:border-primary aria-[invalid=true]:border-danger pointer-coarse:h-11"
          />
          {name && <input type="hidden" name={name} value={iso} />}
          <P.Trigger asChild>
            <button type="button" aria-label={t("open")} className="press absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-[8px] text-muted before:absolute before:-inset-1.5 before:content-[''] [@media(hover:hover)]:hover:bg-primary-soft">
              <Calendar className="size-4" aria-hidden />
            </button>
          </P.Trigger>
        </div>
      </P.Anchor>
      <P.Portal>
        <P.Content align="start" sideOffset={8} collisionPadding={8} className="ov-menu ov-glass z-[60] w-[21rem] max-w-[calc(100vw-1rem)] p-3">
          <div className="mb-2 flex items-center gap-1">
            <button type="button" aria-label={t("previous")} className={arrow} onClick={() => move(-1)}><ChevronLeft className="size-4" aria-hidden /></button>
            <Select aria-label={t("month")} className="min-w-0 flex-1 px-2 text-sm font-semibold" value={view.m} onChange={(e) => setView((v) => ({ ...v, m: +e.target.value }))}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{month.format(utc(2000, i + 1, 1))}</option>)}
            </Select>
            <Select aria-label={t("year")} className="nums w-[5.25rem] shrink-0 px-2 text-sm font-semibold" value={view.y} onChange={(e) => setView((v) => ({ ...v, y: +e.target.value }))}>
              {Array.from({ length: last - first + 1 }, (_, i) => <option key={i} value={last - i}>{last - i}</option>)}
            </Select>
            <button type="button" aria-label={t("next")} className={arrow} onClick={() => move(1)}><ChevronRight className="size-4" aria-hidden /></button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center" role="grid">
            {/* 1 January 2024 was a Monday. */}
            {Array.from({ length: 7 }, (_, i) => <span key={i} className="py-1 text-xs font-medium text-muted" aria-hidden>{weekday.format(utc(2024, 1, i + 1))}</span>)}
            {monthCells(view.y, view.m).map((d, i) => {
              if (!d) return <span key={i} />;
              const day = toIso({ ...view, d });
              return (
                <button
                  key={i}
                  type="button"
                  disabled={!allowed(day)}
                  aria-label={full.format(utc(view.y, view.m, d))}
                  aria-pressed={day === iso}
                  onClick={() => pick(day)}
                  className={cn(
                    "nums press mx-auto flex size-9 items-center justify-center rounded-full text-sm disabled:opacity-30",
                    day === iso ? "bg-primary font-semibold text-primary-fg shadow-sm" : "[@media(hover:hover)]:hover:bg-primary-soft",
                    day === todayIso() && day !== iso && "font-semibold text-primary ring-1 ring-primary/50",
                  )}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between border-t border-border pt-2 text-sm font-medium">
            <button type="button" className="press min-h-9 rounded-full px-3 text-muted" onClick={() => pick("")}>{t("clear")}</button>
            <button type="button" className="press min-h-9 rounded-full px-3 text-primary disabled:opacity-40" disabled={!allowed(todayIso())} onClick={() => pick(todayIso())}>{t("today")}</button>
          </div>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
