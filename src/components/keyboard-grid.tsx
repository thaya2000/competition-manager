"use client";

import { Dots } from "@/components/ui/dots";
import * as React from "react";
import { AlertCircle, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type GridColumn<R> = {
  id: string;
  header: React.ReactNode;
  /** Current persisted value as text. */
  getValue: (row: R) => string;
  readOnly?: boolean;
  inputMode?: "text" | "numeric" | "decimal";
  /** Return an error message to block commit and show the red tooltip, or null/undefined if valid. */
  validate?: (value: string, row: R) => string | null | undefined;
  /** Static classes, or derived from the row (e.g. match/mismatch colouring). */
  className?: string | ((row: R) => string | undefined);
  placeholder?: string;
};

export type GridExtraColumn<R> = {
  id: string;
  header: React.ReactNode;
  render: (row: R) => React.ReactNode;
  /** "before" sits between the row header and the input columns; "after" is the last column. Default "after". */
  position?: "before" | "after";
  className?: string;
};

/**
 * USAGE (mark entry):
 *   <KeyboardGrid label={t("marks")} rows={entries} getRowId={(e) => e.id} rowHeader={(e) => <b>{e.chest}</b>}
 *     rowHeaderLabel={t("participant")}
 *     columns={criteria.map(c => ({ id: c.id, header: c.name, inputMode: "decimal",
 *       getValue: (e) => marks[e.id]?.[c.id] ?? "", validate: (v) => numberOutOfRange(v, c.max) ? t("max", {max: c.max}) : null }))}
 *     onCommit={async (row, col, value) => { const r = await saveMark(...); if (!r.ok) return r.error; }} />
 * Keys: Enter = commit and move down (Shift+Enter up), Tab/Shift+Tab = next/prev cell, ArrowUp/Down = move row,
 * ArrowLeft/Right = move cell when the caret is at the edge, Esc = revert. Cells commit (autosave) on blur/Enter only
 * when changed and valid; an invalid value shows a red tooltip and is never sent. onCommit may throw or return an
 * error string to flag the cell. Optimistic: the typed value stays visible while saving.
 */
export function KeyboardGrid<R>({
  rows, columns, getRowId, rowHeader, rowHeaderLabel, onCommit, label, disabled, className, rowClassName,
  extraColumns, isReadOnly, enterMode = "down", onFinished, onInvalidChange, cellLabel, tableClassName,
}: {
  rows: R[];
  columns: GridColumn<R>[];
  getRowId: (row: R) => string;
  rowHeader: (row: R) => React.ReactNode;
  rowHeaderLabel?: React.ReactNode;
  onCommit: (row: R, column: GridColumn<R>, value: string) => void | string | Promise<void | string>;
  label: string;
  disabled?: boolean;
  className?: string;
  rowClassName?: (row: R) => string | undefined;
  /** Non-input columns (attendance toggles, totals...). */
  extraColumns?: GridExtraColumn<R>[];
  /** Per-cell read-only (e.g. absent rows); such cells are skipped by keyboard navigation. */
  isReadOnly?: (row: R, column: GridColumn<R>) => boolean;
  /** "right-then-down": Enter walks across the row, then to the first cell of the next row. Default "down". */
  enterMode?: "down" | "right-then-down";
  /** Called when Enter has nowhere left to go (end of the grid). */
  onFinished?: () => void;
  /** Called when a cell becomes invalid (message) or valid again (null). */
  onInvalidChange?: (row: R, column: GridColumn<R>, error: string | null) => void;
  /** Accessible name of a cell; defaults to "<header> #<row>". */
  cellLabel?: (row: R, column: GridColumn<R>, rowIndex: number) => string;
  tableClassName?: string;
}) {
  const root = React.useRef<HTMLDivElement>(null);

  const focusCell = (r: number, c: number) => {
    const el = root.current?.querySelector<HTMLInputElement>(`input[data-r="${r}"][data-c="${c}"]:not([readonly])`);
    if (el) { el.focus(); el.select(); return true; }
    return false;
  };
  const move = (r: number, c: number, dr: number, dc: number) => {
    let rr = r + dr, cc = c + dc;
    while (rr >= 0 && rr < rows.length && cc >= 0 && cc < columns.length) {
      if (focusCell(rr, cc)) return;
      rr += dr; cc += dc;
    }
  };

  // Enter: across the row then down (or straight down). Shift+Enter goes up.
  const enter = (r: number, c: number, shift: boolean) => {
    if (shift) { move(r, c, -1, 0); return; }
    if (enterMode === "right-then-down") {
      for (let rr = r; rr < rows.length; rr++) {
        for (let cc = rr === r ? c + 1 : 0; cc < columns.length; cc++) {
          if (focusCell(rr, cc)) return;
        }
      }
      onFinished?.();
      return;
    }
    for (let rr = r + 1; rr < rows.length; rr++) if (focusCell(rr, c)) return;
    onFinished?.();
  };
  const before = extraColumns?.filter((x) => x.position === "before") ?? [];
  const after = extraColumns?.filter((x) => x.position !== "before") ?? [];
  const thCls = "px-3 py-2.5 text-center text-[11px] font-bold uppercase tracking-wide text-primary";

  return (
    <div ref={root} className={cn("overflow-x-auto rounded-[18px] border border-border bg-card shadow-sm", className)}>
      <table className={cn("w-full border-collapse text-sm", tableClassName)} aria-label={label}>
        <thead className="bg-primary-soft">
          <tr>
            <th scope="col" className="sticky left-0 z-10 w-full bg-primary-soft px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wide text-primary">{rowHeaderLabel}</th>
            {before.map((x) => <th key={x.id} scope="col" className={cn(thCls, x.className)}>{x.header}</th>)}
            {columns.map((c) => (
              <th key={c.id} scope="col" className={thCls}>{c.header}</th>
            ))}
            {after.map((x) => <th key={x.id} scope="col" className={cn(thCls, x.className)}>{x.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={getRowId(row)} className={cn("border-b border-border last:border-0", rowClassName?.(row))}>
              <th scope="row" className="sticky left-0 z-10 bg-card px-4 py-1.5 text-left font-medium">{rowHeader(row)}</th>
              {before.map((x) => <td key={x.id} className={cn("px-3 py-1 align-middle", x.className)}>{x.render(row)}</td>)}
              {columns.map((col, c) => (
                <td key={col.id} className="min-w-24 px-1.5 py-1.5 align-middle">
                  <GridCell
                    row={row}
                    column={col}
                    r={r}
                    c={c}
                    disabled={disabled || isReadOnly?.(row, col)}
                    onCommit={onCommit}
                    onNav={(dr, dc) => move(r, c, dr, dc)}
                    onEnter={(shift) => enter(r, c, shift)}
                    onInvalidChange={onInvalidChange}
                    ariaLabel={cellLabel?.(row, col, r) ?? `${typeof col.header === "string" ? col.header : col.id} #${r + 1}`}
                  />
                </td>
              ))}
              {after.map((x) => <td key={x.id} className={cn("px-3 py-1 align-middle", x.className)}>{x.render(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Status = "idle" | "saving" | "saved" | "error";

function GridCell<R>({
  row, column, r, c, disabled, onCommit, onNav, onEnter, onInvalidChange, ariaLabel,
}: {
  row: R;
  column: GridColumn<R>;
  r: number;
  c: number;
  disabled?: boolean;
  onCommit: (row: R, column: GridColumn<R>, value: string) => void | string | Promise<void | string>;
  onNav: (dr: number, dc: number) => void;
  onEnter: (shift: boolean) => void;
  onInvalidChange?: (row: R, column: GridColumn<R>, error: string | null) => void;
  ariaLabel: string;
}) {
  const t = useTranslations("ui");
  const prop = column.getValue(row);
  const [draft, setDraft] = React.useState(prop);
  const [prevProp, setPrevProp] = React.useState(prop);
  const [committed, setCommitted] = React.useState(prop);
  const [status, setStatus] = React.useState<Status>("idle");
  const [message, setMessage] = React.useState<string | null>(null);
  const [invalid, setInvalid] = React.useState<string | null>(null);
  const [focused, setFocused] = React.useState(false);

  // External value changed (refetch / other editor): adopt it unless the user is mid-edit.
  if (prop !== prevProp) {
    setPrevProp(prop);
    if (!focused && draft === committed) {
      setDraft(prop);
    }
    setCommitted(prop);
  }

  const check = (v: string) => column.validate?.(v.trim(), row) ?? null;
  const invalidRef = React.useRef<string | null>(null);
  const flag = (err: string | null) => {
    setInvalid(err);
    if (invalidRef.current !== err) onInvalidChange?.(row, column, err);
    invalidRef.current = err;
  };

  const commit = async (value: string) => {
    const v = value.trim();
    if (v === committed.trim()) { flag(null); return; }
    const err = check(v);
    if (err) { flag(err); return; }
    flag(null);
    setStatus("saving");
    setMessage(null);
    try {
      const res = await onCommit(row, column, v);
      if (typeof res === "string") throw new Error(res);
      setCommitted(v);
      setStatus("saved");
      window.setTimeout(() => setStatus((s) => (s === "saved" ? "idle" : s)), 1500);
    } catch (e) {
      setStatus("error");
      setMessage(e instanceof Error && e.message ? e.message : t("grid.error"));
    }
  };

  const readOnly = column.readOnly || disabled;
  const tip = invalid ?? (status === "error" ? message : null);
  const showError = !!tip;

  return (
    <div className="relative">
      <Tooltip content={tip} open={showError && focused ? true : undefined} tone="danger" side="top">
        <input
          data-r={r}
          data-c={c}
          value={draft}
          readOnly={readOnly}
          inputMode={column.inputMode}
          placeholder={readOnly ? (column.placeholder ?? "–") : column.placeholder}
          enterKeyHint="next"
          aria-label={ariaLabel}
          aria-invalid={showError}
          autoComplete="off"
          onFocus={(e) => { setFocused(true); e.currentTarget.select(); }}
          onBlur={() => { setFocused(false); if (!readOnly) void commit(draft); }}
          onChange={(e) => {
            setDraft(e.target.value);
            setStatus("idle");
            flag(check(e.target.value));
          }}
          onKeyDown={(e) => {
            const el = e.currentTarget;
            if (e.key === "Enter") { e.preventDefault(); void commit(draft); onEnter(e.shiftKey); }
            else if (e.key === "ArrowDown") { e.preventDefault(); onNav(1, 0); }
            else if (e.key === "ArrowUp") { e.preventDefault(); onNav(-1, 0); }
            else if (e.key === "ArrowRight" && el.selectionStart === el.value.length && el.selectionEnd === el.value.length) { e.preventDefault(); onNav(0, 1); }
            else if (e.key === "ArrowLeft" && el.selectionStart === 0 && el.selectionEnd === 0) { e.preventDefault(); onNav(0, -1); }
            else if (e.key === "Escape") { setDraft(committed); flag(null); setStatus("idle"); }
          }}
          className={cn(
            "nums h-11 w-full min-w-20 rounded-[12px] border border-border bg-card px-3 pr-8 text-base shadow-sm transition-[border-color,box-shadow] focus-visible:border-primary focus-visible:shadow-[0_0_0_3px_var(--color-primary-soft)] read-only:border-transparent read-only:bg-transparent read-only:shadow-none read-only:text-muted aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger-soft",
            typeof column.className === "function" ? column.className(row) : column.className,
          )}
        />
      </Tooltip>
      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" aria-live="polite">
        {status === "saving" && <><Dots className="text-muted" /><span className="sr-only">{t("grid.saving")}</span></>}
        {status === "saved" && <><Check className="size-4 text-success" aria-hidden /><span className="sr-only">{t("grid.saved")}</span></>}
        {showError && <><AlertCircle className="size-4 text-danger" aria-hidden /><span className="sr-only">{tip}</span></>}
      </span>
    </div>
  );
}
