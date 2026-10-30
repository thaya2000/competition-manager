"use client";

import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CriterionControl, fmt } from "./criterion-control";
import { maxTotal, seatTotal } from "./marking-utils";
import type { JudgeCriterion, JudgeSeat } from "./types";

export function AttendanceToggle({
  value,
  onChange,
  disabled,
  compact,
}: {
  value: JudgeSeat["attendance"];
  onChange: (v: "PRESENT" | "ABSENT") => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const t = useTranslations("judge.marking");
  const opt = (v: "PRESENT" | "ABSENT", Icon: typeof Check, on: string) => (
    <button
      type="button"
      aria-pressed={value === v}
      disabled={disabled}
      onClick={() => onChange(v)}
      className={cn(
        "press flex flex-1 items-center justify-center gap-1.5 rounded-xl font-semibold disabled:opacity-60",
        compact ? "min-h-11 px-3 text-sm" : "min-h-12 text-base",
        value === v ? on : "text-muted",
      )}
    >
      <Icon className="size-4" aria-hidden />
      {v === "PRESENT" ? t("present") : t("absent")}
    </button>
  );
  return (
    <div role="group" aria-label={t("attendance")} className="flex gap-1 rounded-2xl border border-border bg-background p-1">
      {opt("PRESENT", Check, "bg-success-soft text-success")}
      {opt("ABSENT", X, "bg-danger-soft text-danger")}
    </div>
  );
}

export function ParticipantPanel({
  seat,
  criteria,
  readOnly,
  onMark,
  onAttendance,
  onNote,
}: {
  seat: JudgeSeat;
  criteria: JudgeCriterion[];
  readOnly: boolean;
  onMark: (criterionId: string, v: number) => void;
  onAttendance: (v: "PRESENT" | "ABSENT") => void;
  onNote: (v: string) => void;
}) {
  const t = useTranslations("judge.marking");
  const absent = seat.attendance === "ABSENT";
  return (
    <div className="space-y-4 px-4 pb-6 pt-2">
      <div>
        <h2 className="text-balance text-3xl font-semibold leading-tight [overflow-wrap:anywhere]">{seat.name}</h2>
        <div className="nums mt-2 flex flex-wrap gap-2 text-sm">
          <span className="rounded-full bg-primary-soft px-3 py-1 font-semibold text-primary">{t("index", { value: seat.indexNumber })}</span>
          <span className="rounded-full bg-border px-3 py-1 font-medium text-muted">{t("seat", { n: seat.seatNumber })}</span>
        </div>
      </div>

      <AttendanceToggle value={seat.attendance} onChange={onAttendance} disabled={readOnly} />
      {seat.attendance === "UNKNOWN" && !readOnly && <p className="-mt-2 text-sm text-muted">{t("attendanceUnknown")}</p>}

      {absent ? (
        <p className="rounded-2xl bg-danger-soft px-4 py-5 text-center text-danger">{t("absentNote")}</p>
      ) : (
        <>
          {criteria.map((c) => (
            <CriterionControl key={c.id} criterion={c} value={seat.marks[c.id]} disabled={readOnly} onChange={(v) => onMark(c.id, v)} />
          ))}
          <div className="flex items-baseline justify-between rounded-2xl bg-primary-soft px-4 py-3">
            <span className="font-semibold text-primary">{t("total")}</span>
            <span className="nums text-3xl font-semibold text-primary">
              {fmt(seatTotal(seat, criteria))}
              <span className="ml-1 text-base font-medium opacity-70">/ {fmt(maxTotal(criteria))}</span>
            </span>
          </div>
        </>
      )}

      <div>
        <label htmlFor={`note-${seat.seatId}`} className="mb-1.5 block text-sm font-medium">
          {t("notes")}
        </label>
        <textarea
          id={`note-${seat.seatId}`}
          defaultValue={seat.note}
          key={seat.seatId}
          disabled={readOnly}
          maxLength={1000}
          rows={2}
          placeholder={t("notesPlaceholder")}
          onChange={(e) => onNote(e.target.value)}
          className="w-full rounded-2xl border border-border bg-card px-3 py-2 text-base shadow-sm placeholder:text-muted/70 focus-visible:border-primary disabled:opacity-60"
        />
      </div>
    </div>
  );
}
