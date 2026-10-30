"use client";

import * as React from "react";
import { Check, Lock, UserCheck, UserX } from "lucide-react";
import { useTranslations } from "next-intl";
import { judgeTotal, validateMark } from "@/domain";
import { cn } from "@/lib/utils";
import type { SheetData } from "@/server/queries/marks";

export type CellText = Record<string, Record<string, string>>;
type Row = SheetData["rows"][number];
type Criterion = SheetData["criteria"][number];

/** Parse a typed cell. Empty is fine (just incomplete); anything else is validated against max and step. */
export function cellError(text: string, c: Criterion): { code: "NOT_A_NUMBER" | "NEGATIVE" | "ABOVE_MAX" | "NOT_MULTIPLE_OF_STEP"; max: number; step: number } | null {
  const s = text.trim();
  if (s === "") return null;
  const n = Number(s.replace(",", "."));
  const v = validateMark(n, c.max, c.step);
  return v.ok ? null : { code: v.error!, max: c.max, step: c.step };
}

export function cellNumber(text: string | undefined): number | null {
  if (text === undefined || text.trim() === "") return null;
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function rowTotalOf(text: Record<string, string> | undefined, criteria: Criterion[]) {
  const vals: number[] = [];
  for (const c of criteria) {
    const raw = text?.[c.id];
    if (raw === undefined || cellError(raw, c)) continue;
    const n = cellNumber(raw);
    if (n !== null) vals.push(n);
  }
  return judgeTotal(vals);
}

/** Keyboard-first mark grid (local until the shared KeyboardGrid lands). Enter: right, then down. */
export function MarkGrid({
  rows, criteria, text, readOnly, checkMode, checkText, savedTotals, attendance,
  onChange, onCommit, onAttendance, onCheckChange, onFinished,
}: {
  rows: Row[];
  criteria: Criterion[];
  text: CellText;
  readOnly: boolean;
  checkMode: boolean;
  checkText: Record<string, string>;
  savedTotals: Record<string, number>;
  attendance: Record<string, Row["attendance"]>;
  onChange: (seatId: string, criterionId: string, value: string) => void;
  onCommit: (seatId: string, criterionId: string) => void;
  onAttendance: (seatId: string, a: Row["attendance"]) => void;
  onCheckChange: (seatId: string, value: string) => void;
  onFinished: () => void;
}) {
  const t = useTranslations("marks");
  const refs = React.useRef(new Map<string, HTMLInputElement>());
  const cols = checkMode ? 1 : criteria.length;
  const ref = (r: number, c: number) => (el: HTMLInputElement | null) => {
    const k = `${r}:${c}`;
    if (el) refs.current.set(k, el);
    else refs.current.delete(k);
  };
  const isOpen = (r: number) => attendance[rows[r].seatId] !== "ABSENT";

  const focusCell = (r: number, c: number) => {
    const el = refs.current.get(`${r}:${c}`);
    if (el) { el.focus(); el.select(); return true; }
    return false;
  };
  // Row stepping skips absent rows (they have no inputs).
  function step(r: number, c: number, dir: "down" | "up") {
    const delta = dir === "down" ? 1 : -1;
    for (let i = r + delta; i >= 0 && i < rows.length; i += delta) {
      if (isOpen(i) && focusCell(i, c)) return true;
    }
    return false;
  }
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (c + 1 < cols) { focusCell(r, c + 1); return; }
      if (!step(r, 0, "down")) onFinished();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      step(r, c, "down");
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      step(r, c, "up");
    }
  };

  return (
    <div className="overflow-x-auto rounded-[12px] border border-border bg-card shadow-sm">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-primary-soft/50 text-left text-xs text-muted">
            <th scope="col" className="px-3 py-2.5 font-medium">{t("grid.seat")}</th>
            <th scope="col" className="sticky left-0 z-10 bg-[color-mix(in_srgb,var(--primary-soft)_50%,var(--card))] px-3 py-2.5 font-medium">{t("grid.participant")}</th>
            <th scope="col" className="px-3 py-2.5 font-medium">{t("grid.attendance")}</th>
            {checkMode ? (
              <th scope="col" className="px-3 py-2.5 font-medium">{t("grid.recheckTotal")}</th>
            ) : (
              criteria.map((c) => (
                <th key={c.id} scope="col" className="min-w-24 px-3 py-2.5 font-medium">
                  <span className="block text-foreground">{c.name}</span>
                  <span className="nums">{t("grid.max", { max: c.max })}</span>
                </th>
              ))
            )}
            <th scope="col" className="px-3 py-2.5 text-right font-medium">{t("grid.total")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => {
            const att = attendance[row.seatId];
            const absent = att === "ABSENT";
            const total = rowTotalOf(text[row.seatId], criteria);
            const hasAny = criteria.some((c) => (text[row.seatId]?.[c.id] ?? "").trim() !== "");
            return (
              <tr key={row.seatId} className={cn("border-b border-border last:border-0", absent && "bg-border/30 text-muted")}>
                <td className="nums px-3 py-2 text-muted">{row.seatNumber}</td>
                <td className="sticky left-0 z-10 min-w-44 bg-card px-3 py-2">
                  <span className="block font-medium leading-tight">{row.name}</span>
                  <span className="nums block text-xs text-muted">{row.indexNumber}</span>
                </td>
                <td className="px-3 py-2">
                  <div role="group" aria-label={t("grid.attendanceFor", { name: row.name })} className="inline-flex overflow-hidden rounded-[8px] border border-border">
                    <button
                      type="button" disabled={readOnly}
                      aria-pressed={att === "PRESENT"} aria-label={t("grid.present")}
                      onClick={() => onAttendance(row.seatId, att === "PRESENT" ? "UNKNOWN" : "PRESENT")}
                      className={cn("press flex h-11 min-w-11 items-center justify-center gap-1 px-2.5 text-xs font-medium disabled:opacity-60",
                        att === "PRESENT" ? "bg-success-soft text-success" : "bg-card text-muted [@media(hover:hover)]:hover:bg-primary-soft")}
                    >
                      <UserCheck className="size-4" aria-hidden /><span className="hidden lg:inline">{t("grid.present")}</span>
                    </button>
                    <button
                      type="button" disabled={readOnly}
                      aria-pressed={absent} aria-label={t("grid.absent")}
                      onClick={() => onAttendance(row.seatId, absent ? "UNKNOWN" : "ABSENT")}
                      className={cn("press flex h-11 min-w-11 items-center justify-center gap-1 border-l border-border px-2.5 text-xs font-medium disabled:opacity-60",
                        absent ? "bg-danger-soft text-danger" : "bg-card text-muted [@media(hover:hover)]:hover:bg-primary-soft")}
                    >
                      <UserX className="size-4" aria-hidden /><span className="hidden lg:inline">{t("grid.absent")}</span>
                    </button>
                  </div>
                </td>
                {checkMode ? (
                  <td className="px-3 py-2">
                    <CheckCell
                      value={checkText[row.seatId] ?? ""} saved={savedTotals[row.seatId]} disabled={absent}
                      label={t("grid.recheckFor", { name: row.name })}
                      inputRef={ref(r, 0)} onChange={(v) => onCheckChange(row.seatId, v)} onKeyDown={(e) => onKey(e, r, 0)}
                    />
                  </td>
                ) : (
                  criteria.map((c, ci) => {
                    const value = text[row.seatId]?.[c.id] ?? "";
                    const err = cellError(value, c);
                    const errId = `err-${row.seatId}-${c.id}`;
                    return (
                      <td key={c.id} className="relative px-3 py-2">
                        {readOnly || absent ? (
                          <span className="nums block h-11 content-center text-base">{absent ? "–" : value || "–"}</span>
                        ) : (
                          <>
                            <input
                              ref={ref(r, ci)}
                              value={value}
                              inputMode="decimal"
                              enterKeyHint="next"
                              autoComplete="off"
                              aria-label={t("grid.cellLabel", { name: row.name, criterion: c.name })}
                              aria-invalid={!!err}
                              aria-describedby={err ? errId : undefined}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => onChange(row.seatId, c.id, e.target.value)}
                              onBlur={() => onCommit(row.seatId, c.id)}
                              onKeyDown={(e) => onKey(e, r, ci)}
                              className={cn(
                                "nums h-11 w-full min-w-20 rounded-[8px] border bg-card px-2 text-center text-base shadow-sm focus-visible:border-primary",
                                err ? "border-danger bg-danger-soft text-danger" : "border-border",
                              )}
                            />
                            {err && (
                              <span id={errId} role="alert" className="nums absolute left-1/2 top-[calc(100%-6px)] z-20 -translate-x-1/2 whitespace-nowrap rounded-[6px] bg-danger px-2 py-1 text-xs font-medium text-white shadow-md">
                                {err.code === "ABOVE_MAX" ? t("grid.errMax", { max: err.max })
                                  : err.code === "NEGATIVE" ? t("grid.errMin")
                                  : err.code === "NOT_MULTIPLE_OF_STEP" ? t("grid.errStep", { step: err.step })
                                  : t("grid.errNumber")}
                              </span>
                            )}
                          </>
                        )}
                      </td>
                    );
                  })
                )}
                <td className="nums px-3 py-2 text-right text-base font-semibold">
                  {absent ? <span className="text-muted">–</span> : hasAny ? total.toFixed(2).replace(/\.00$/, "") : <span className="text-muted">–</span>}
                  {readOnly && !absent && <Lock className="ml-1.5 inline size-3.5 text-muted" aria-hidden />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CheckCell({
  value, saved, disabled, label, inputRef, onChange, onKeyDown,
}: {
  value: string; saved: number | undefined; disabled: boolean; label: string;
  inputRef: (el: HTMLInputElement | null) => void;
  onChange: (v: string) => void; onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  const t = useTranslations("marks");
  const typed = value.trim() === "" ? null : Number(value.trim().replace(",", "."));
  const match = typed !== null && saved !== undefined && Math.abs(typed - saved) < 0.0001;
  const mismatch = typed !== null && !match;
  if (disabled) return <span className="text-muted">–</span>;
  return (
    <div className="flex items-center gap-2">
      <input
        ref={inputRef} value={value} inputMode="decimal" enterKeyHint="next" autoComplete="off" aria-label={label}
        aria-invalid={mismatch}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        className={cn("nums h-11 w-24 rounded-[8px] border bg-card px-2 text-center text-base shadow-sm focus-visible:border-primary",
          mismatch ? "border-danger bg-danger-soft text-danger" : match ? "border-success bg-success-soft" : "border-border")}
      />
      {match && <Check className="size-4 text-success" aria-label={t("grid.match")} />}
      {mismatch && <span role="alert" className="nums text-xs font-medium text-danger">{t("grid.mismatch", { saved: saved ?? 0 })}</span>}
    </div>
  );
}
