"use client";

import * as React from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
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
  className?: string;
  placeholder?: string;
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

  return (
    <div ref={root} className={cn("overflow-x-auto rounded-[12px] border border-border bg-card shadow-[var(--shadow-sm)]", className)}>
      <table className="w-full border-collapse text-sm" aria-label={label}>
        <thead className="bg-background/60">
          <tr>
            <th scope="col" className="sticky left-0 z-10 border-b border-border bg-card px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted">{rowHeaderLabel}</th>
            {columns.map((c) => (
              <th key={c.id} scope="col" className="border-b border-border px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted">{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={getRowId(row)} className={cn("border-b border-border last:border-0", rowClassName?.(row))}>
              <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-1 text-left font-medium">{rowHeader(row)}</th>
              {columns.map((col, c) => (
                <td key={col.id} className="p-1 align-middle">
                  <GridCell
                    row={row}
                    column={col}
                    r={r}
                    c={c}
                    disabled={disabled}
                    onCommit={onCommit}
                    onNav={(dr, dc) => move(r, c, dr, dc)}
                    ariaLabel={`${typeof col.header === "string" ? col.header : col.id} #${r + 1}`}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Status = "idle" | "saving" | "saved" | "error";

function GridCell<R>({
  row, column, r, c, disabled, onCommit, onNav, ariaLabel,
}: {
  row: R;
  column: GridColumn<R>;
  r: number;
  c: number;
  disabled?: boolean;
  onCommit: (row: R, column: GridColumn<R>, value: string) => void | string | Promise<void | string>;
  onNav: (dr: number, dc: number) => void;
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

  const commit = async (value: string) => {
    const v = value.trim();
    if (v === committed.trim()) { setInvalid(null); return; }
    const err = check(v);
    if (err) { setInvalid(err); return; }
    setInvalid(null);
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
          placeholder={column.placeholder}
          aria-label={ariaLabel}
          aria-invalid={showError}
          autoComplete="off"
          onFocus={(e) => { setFocused(true); e.currentTarget.select(); }}
          onBlur={() => { setFocused(false); if (!readOnly) void commit(draft); }}
          onChange={(e) => {
            setDraft(e.target.value);
            setStatus("idle");
            setInvalid(check(e.target.value));
          }}
          onKeyDown={(e) => {
            const el = e.currentTarget;
            if (e.key === "Enter") { e.preventDefault(); void commit(draft); onNav(e.shiftKey ? -1 : 1, 0); }
            else if (e.key === "ArrowDown") { e.preventDefault(); onNav(1, 0); }
            else if (e.key === "ArrowUp") { e.preventDefault(); onNav(-1, 0); }
            else if (e.key === "ArrowRight" && el.selectionStart === el.value.length && el.selectionEnd === el.value.length) { e.preventDefault(); onNav(0, 1); }
            else if (e.key === "ArrowLeft" && el.selectionStart === 0 && el.selectionEnd === 0) { e.preventDefault(); onNav(0, -1); }
            else if (e.key === "Escape") { setDraft(committed); setInvalid(null); setStatus("idle"); }
          }}
          className={cn(
            "nums h-11 w-full min-w-20 rounded-[8px] border border-transparent bg-background/50 px-3 pr-8 text-base focus-visible:border-primary focus-visible:bg-card read-only:bg-transparent read-only:text-muted aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger-soft",
            column.className,
          )}
        />
      </Tooltip>
      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" aria-live="polite">
        {status === "saving" && <><Loader2 className="size-4 animate-spin text-muted" aria-hidden /><span className="sr-only">{t("grid.saving")}</span></>}
        {status === "saved" && <><Check className="size-4 text-success" aria-hidden /><span className="sr-only">{t("grid.saved")}</span></>}
        {showError && <><AlertCircle className="size-4 text-danger" aria-hidden /><span className="sr-only">{tip}</span></>}
      </span>
    </div>
  );
}
