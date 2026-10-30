"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { validateMark } from "@/domain";
import { cn } from "@/lib/utils";
import { AttendanceToggle } from "./participant-panel";
import { fmt } from "./criterion-control";
import { maxTotal, seatTotal } from "./marking-utils";
import type { JudgeCriterion, JudgeSeat } from "./types";

function MarkCell({ criterion, value, disabled, onChange }: { criterion: JudgeCriterion; value: number | undefined; disabled: boolean; onChange: (v: number | null) => void }) {
  const t = useTranslations("judge.marking");
  const [text, setText] = useState<string | null>(null); // null = mirror the prop
  const shown = text ?? (value === undefined ? "" : fmt(value));
  const n = shown.trim() === "" ? null : Number(shown);
  const invalid = n !== null && !validateMark(n, criterion.max, criterion.step).ok;
  return (
    <input
      type="text"
      inputMode="decimal"
      enterKeyHint="next"
      value={shown}
      disabled={disabled}
      aria-label={criterion.name}
      aria-invalid={invalid || undefined}
      title={invalid ? t("valueOutOfRange", { max: fmt(criterion.max), step: fmt(criterion.step) }) : undefined}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const v = e.target.value.replace(",", ".");
        if (!/^\d*\.?\d{0,2}$/.test(v)) return;
        setText(v);
        if (v.trim() === "") onChange(null);
        else if (validateMark(Number(v), criterion.max, criterion.step).ok) onChange(Number(v));
      }}
      onBlur={() => setText(null)}
      className={cn(
        "nums h-11 w-20 rounded-xl border border-border bg-card px-2 text-center text-base shadow-sm focus-visible:border-primary disabled:opacity-60",
        invalid && "border-danger bg-danger-soft",
        !invalid && value === undefined && "bg-warning-soft/60",
      )}
    />
  );
}

/** Compact, editable grid for tablets. Same state and autosave as the one-at-a-time view. */
export function MarksTable({
  seats,
  criteria,
  readOnly,
  onMark,
  onAttendance,
}: {
  seats: JudgeSeat[];
  criteria: JudgeCriterion[];
  readOnly: boolean;
  onMark: (seatId: string, criterionId: string, v: number | null) => void;
  onAttendance: (seatId: string, v: "PRESENT" | "ABSENT") => void;
}) {
  const t = useTranslations("judge.marking.table");
  return (
    <div className="min-h-0 flex-1 overflow-auto overscroll-contain px-2 pb-6">
      <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
        <thead className="sticky top-0 z-10 bg-background">
          <tr className="text-left text-xs uppercase tracking-wide text-muted">
            <th className="px-2 py-2">{t("seat")}</th>
            <th className="px-2 py-2">{t("name")}</th>
            <th className="px-2 py-2" />
            {criteria.map((c) => (
              <th key={c.id} className="px-2 py-2 text-center">
                <span className="block normal-case tracking-normal">{c.name}</span>
                <span className="nums font-normal">/ {fmt(c.max)}</span>
              </th>
            ))}
            <th className="px-2 py-2 text-right">{t("total")}</th>
          </tr>
        </thead>
        <tbody>
          {seats.map((s) => (
            <tr key={s.seatId} className={cn(s.attendance === "ABSENT" && "opacity-60")}>
              <td className="nums border-t border-border px-2 py-2 text-muted">{s.seatNumber}</td>
              <td className="max-w-56 border-t border-border px-2 py-2">
                <p className="font-semibold [overflow-wrap:anywhere]">{s.name}</p>
                <p className="nums text-xs text-muted">{s.indexNumber}</p>
              </td>
              <td className="w-44 border-t border-border px-2 py-2">
                <AttendanceToggle compact value={s.attendance} disabled={readOnly} onChange={(v) => onAttendance(s.seatId, v)} />
              </td>
              {criteria.map((c) => (
                <td key={c.id} className="border-t border-border px-2 py-2 text-center">
                  <MarkCell criterion={c} value={s.marks[c.id]} disabled={readOnly || s.attendance === "ABSENT"} onChange={(v) => onMark(s.seatId, c.id, v)} />
                </td>
              ))}
              <td className="nums border-t border-border px-2 py-2 text-right text-base font-semibold">
                {s.attendance === "ABSENT" ? "-" : `${fmt(seatTotal(s, criteria))} / ${fmt(maxTotal(criteria))}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
