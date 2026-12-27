"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCheck, Lock, LockOpen, ScanEye, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { markCellError, parseMarkText, rowTotalFromText, sheetCompleteness } from "@/domain";
import { KeyboardGrid, type GridColumn, type GridExtraColumn } from "@/components/keyboard-grid";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ReasonDialog } from "@/components/reason-dialog";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { InfoHint } from "@/components/ui/info-hint";
import { lockRound, saveFinal, saveMark, setAttendance, submitSheet, switchRoundToPaper, unlockSheet } from "@/lib/api/marks";
import type { SheetData } from "@/lib/api/marks";
import { AttendanceToggle } from "./attendance-toggle";

type CellText = Record<string, Record<string, string>>;
type Row = SheetData["rows"][number];
type Criterion = SheetData["criteria"][number];
type Att = Row["attendance"];
type Result = { ok: boolean; error?: string; detail?: string };
/** What gets typed: every part, each judge's total, or one final mark for all judges. */
const MODES = ["criteria", "total", "final"] as const;
type Mode = (typeof MODES)[number];
const storedMode = (): Mode => MODES.find((m) => m === window.localStorage.getItem("marks-mode")) ?? "criteria";

export function SheetEditor({
  data, canUnlock, canLock, canSwitch, judges,
}: { judges: React.ReactNode; data: SheetData; canUnlock: boolean; canLock: boolean; canSwitch: boolean }) {
  const t = useTranslations("marks");
  const router = useRouter();
  const { round, criteria, rows, judgeId } = data;

  const [text, setText] = React.useState<CellText>(() => {
    const o: CellText = {};
    for (const r of rows) o[r.seatId] = Object.fromEntries([...Object.entries(r.marks), ...(r.finalMark == null ? [] : [["FINAL", r.finalMark] as const])].map(([k, v]) => [k, String(v)]));
    return o;
  });
  // Last text the server confirmed per cell: the rollback target and the "unchanged" check.
  const saved = React.useRef<CellText>(JSON.parse(JSON.stringify(text)) as CellText);
  const versions = React.useRef(new Map<string, number>());
  const [attendance, setAtt] = React.useState<Record<string, Att>>(() => Object.fromEntries(rows.map((r) => [r.seatId, r.attendance])));
  const [checkMode, setCheckMode] = React.useState(false);
  const [mode, setMode] = React.useState<Mode>(() =>
    rows.some((r) => r.finalMark != null) ? "final" : rows.some((r) => r.marks.TOTAL !== undefined) ? "total" : storedMode());
  const pickMode = (m: Mode) => { setMode(m); setCheckMode(false); setInvalidCells(new Set()); window.localStorage.setItem("marks-mode", m); };
  // a total stands for the whole scheme
  const whole = (id: string): Criterion => ({ id, name: t(id === "FINAL" ? "mode.final" : "mode.total"), max: criteria.reduce((n, c) => n + c.max, 0), step: Math.min(...criteria.map((c) => c.step)) });
  const typedColumns = mode === "criteria" ? criteria : [whole(mode === "final" ? "FINAL" : "TOTAL")];
  const [checkText, setCheckText] = React.useState<Record<string, string>>({});
  const [invalidCells, setInvalidCells] = React.useState<Set<string>>(() => new Set());
  const [pendingSaves, setPendingSaves] = React.useState(0);
  const [dialog, setDialog] = React.useState<null | "submit" | "unlock" | "lock" | "paper">(null);
  const [busy, startBusy] = React.useTransition();
  const submitRef = React.useRef<HTMLButtonElement>(null);

  const submitted = data.sheet?.status === "SUBMITTED";
  const roundOpen = round.status === "SEATED" || round.status === "MARKING";
  const digital = round.markSource === "DIGITAL";
  const readOnly = !roundOpen || digital || (mode !== "final" && (submitted || !judgeId));

  const err = (res: Result) => {
    const code = res.error ?? "UNKNOWN";
    const known = ["ABOVE_MAX", "NEGATIVE", "NOT_MULTIPLE_OF_STEP", "NOT_A_NUMBER", "DIGITAL_ROUND", "ROUND_CLOSED", "NOT_ASSIGNED", "ABSENT", "SHEET_LOCKED", "INCOMPLETE", "ATTENDANCE_UNSET", "NO_PRESENT", "NO_SCHEME", "REASON_REQUIRED", "NO_SUBMITTED", "NOT_SUBMITTED", "NOT_FOUND"];
    return known.includes(code) ? t(`errors.${code}`, { count: Number(res.detail ?? 0), max: Number(res.detail ?? 0) }) : t("errors.UNKNOWN");
  };
  const guard = async <T extends Result>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch {
      toast.error(t("errors.UNKNOWN"));
      return null;
    }
  };

  const onCommit = async (row: Row, c: Criterion, raw: string): Promise<string | void> => {
    if (!judgeId && c.id !== "FINAL") return;
    const seatId = row.seatId;
    const criterionId = c.id;
    const value = raw.trim();
    const before = saved.current[seatId]?.[criterionId] ?? "";
    if (value === before || markCellError(value, c)) return; // invalid cells stay red, nothing is sent
    const key = `${seatId}:${criterionId}`;
    const version = (versions.current.get(key) ?? 0) + 1;
    versions.current.set(key, version);

    // Optimistic: show the value as saved; roll back to the last confirmed text if the save fails.
    saved.current[seatId] = { ...saved.current[seatId], [criterionId]: value };
    setText((p) => {
      const row: Record<string, string> = { ...p[seatId], [criterionId]: value };
      // as on the server: a total and the part marks never stand side by side
      if (value !== "" && criterionId === "TOTAL") for (const x of criteria) delete row[x.id];
      else if (value !== "" && criterionId !== "FINAL") delete row.TOTAL;
      return { ...p, [seatId]: row };
    });
    if (value !== "" && attendance[seatId] === "UNKNOWN") setAtt((p) => ({ ...p, [seatId]: "PRESENT" }));
    setPendingSaves((n) => n + 1);
    const res = await guard(() => criterionId === "FINAL"
      ? saveFinal({ roundId: round.id, seatId, value: parseMarkText(value) })
      : saveMark({ roundId: round.id, judgeId: judgeId!, seatId, criterionId, value: parseMarkText(value) }));
    setPendingSaves((n) => n - 1);
    if (res?.ok) return;
    if (versions.current.get(key) !== version) return; // a newer edit owns this cell now
    saved.current[seatId] = { ...saved.current[seatId], [criterionId]: before };
    setText((p) => ({ ...p, [seatId]: { ...p[seatId], [criterionId]: before } }));
    const message = res ? err(res) : t("errors.UNKNOWN");
    if (res) toast.error(message);
    return message;
  };

  const onAttendance = async (seatId: string, next: Att) => {
    const prev = attendance[seatId];
    setAtt((p) => ({ ...p, [seatId]: next }));
    if (next === "ABSENT") setText((p) => ({ ...p, [seatId]: {} }));
    const res = await guard(() => setAttendance({ roundId: round.id, seatId, attendance: next }));
    if (res?.ok) {
      if (next === "ABSENT") saved.current[seatId] = {};
      return;
    }
    setAtt((p) => ({ ...p, [seatId]: prev }));
    if (next === "ABSENT") setText((p) => ({ ...p, [seatId]: { ...saved.current[seatId] } }));
    if (res) toast.error(err(res));
  };

  // Progress counts rows that must be filled (everyone not marked absent).
  const active = rows.filter((r) => attendance[r.seatId] !== "ABSENT");
  const valueOf = (seatId: string, c: Criterion) => {
    const v = text[seatId]?.[c.id] ?? "";
    return markCellError(v, c) ? null : parseMarkText(v);
  };
  // a judge's typed total also completes their row
  const byRow: Record<string, Record<string, number | null>> = {};
  for (const r of active) {
    const total = mode === "final" ? null : valueOf(r.seatId, whole("TOTAL"));
    byRow[r.seatId] = Object.fromEntries(typedColumns.map((c) => [c.id, total ?? valueOf(r.seatId, c)]));
  }
  const completeness = sheetCompleteness(active.map((r) => r.seatId), typedColumns.map((c) => c.id), byRow);
  const incompleteRows = new Set(completeness.missing.map((m) => m.participantId));
  const doneRows = active.length - incompleteRows.size;
  const undecided = rows.filter((r) => attendance[r.seatId] === "UNKNOWN" && incompleteRows.has(r.seatId)).length;
  const hasInvalid = invalidCells.size > 0;
  const percent = active.length ? Math.round((doneRows / active.length) * 100) : 0;
  const canSubmit = !readOnly && criteria.length > 0 && completeness.complete && active.length > 0 && !hasInvalid && pendingSaves === 0;
  const savedTotals = Object.fromEntries(rows.map((r) => [r.seatId, parseMarkText(text[r.seatId]?.TOTAL ?? "") ?? rowTotalFromText(text[r.seatId], criteria)]));
  const isAbsent = (r: Row) => attendance[r.seatId] === "ABSENT";

  const markError = (v: string, c: Criterion) => {
    const e = markCellError(v, c);
    if (!e) return null;
    return e.code === "ABOVE_MAX" ? t("grid.errMax", { max: e.max })
      : e.code === "NEGATIVE" ? t("grid.errMin")
      : e.code === "NOT_MULTIPLE_OF_STEP" ? t("grid.errStep", { step: e.step })
      : t("grid.errNumber");
  };
  const checkMatch = (r: Row) => {
    const typed = parseMarkText(checkText[r.seatId]);
    return typed !== null && Math.abs(typed - (savedTotals[r.seatId] ?? 0)) < 0.0001;
  };
  const columns: GridColumn<Row>[] = checkMode
    ? [{
        id: "check",
        header: t("grid.recheckTotal"),
        inputMode: "decimal",
        getValue: (r) => checkText[r.seatId] ?? "",
        validate: (v, r) => {
          if (v === "") return null;
          const typed = parseMarkText(v);
          if (typed === null) return t("grid.errNumber");
          return Math.abs(typed - (savedTotals[r.seatId] ?? 0)) < 0.0001 ? null : t("grid.mismatch", { saved: savedTotals[r.seatId] ?? 0 });
        },
        className: (r) => cn("w-24 text-center", checkMatch(r) && "border-success bg-success-soft"),
      }]
    : typedColumns.map((c) => ({
        id: c.id,
        header: <><span className="block">{c.name}</span><span className="nums mt-0.5 inline-block rounded-full bg-card px-2 text-[10px] font-semibold normal-case text-muted">{t("grid.max", { max: c.max })}</span></>,
        inputMode: "decimal" as const,
        getValue: (r: Row) => text[r.seatId]?.[c.id] ?? "",
        validate: (v: string) => markError(v, c),
        className: "mx-auto max-w-32 text-center font-semibold",
      }));
  const extraColumns: GridExtraColumn<Row>[] = [
    {
      id: "attendance", position: "before", header: t("grid.attendance"),
      render: (r) => <AttendanceToggle name={r.name} value={attendance[r.seatId]} disabled={readOnly} onChange={(next) => void onAttendance(r.seatId, next)} />,
    },
    ...(mode !== "criteria" ? [] : [{
      id: "total", header: t("grid.total"), className: "nums w-24 text-right",
      render: (r) => {
        const has = [...criteria, { id: "TOTAL" }].some((c) => (text[r.seatId]?.[c.id] ?? "").trim() !== "");
        return (
          <>
            {isAbsent(r) || !has ? <span className="text-muted">–</span> : <span className="inline-block min-w-12 rounded-full bg-primary-soft px-2.5 py-1 text-center text-base font-bold text-primary">{savedTotals[r.seatId].toFixed(2).replace(/\.00$/, "")}</span>}
            {readOnly && !isAbsent(r) && <Lock className="ml-1.5 inline size-3.5 text-muted" aria-hidden />}
          </>
        );
      },
    } satisfies GridExtraColumn<Row>]),
  ];

  const run = (fn: () => Promise<Result | null>, okMsg: string, after?: (r: Result) => void) =>
    new Promise<void>((resolve, reject) => {
      startBusy(async () => {
        const res = await fn();
        if (res?.ok) { toast.success(okMsg); after?.(res); router.refresh(); resolve(); }
        else { if (res) toast.error(err(res)); reject(new Error("failed")); }
      });
    });

  const slotName = data.slots.find((s) => s.judgeId === judgeId)?.judgeName ?? "";

  return (
    <div className="space-y-3">
      {digital && (
        <Banner tone="warning" icon={<AlertTriangle />} title={t("banner.digitalTitle")} body={t("banner.digitalBody")}>
          {canSwitch && <Button size="sm" variant="secondary" onClick={() => setDialog("paper")}>{t("banner.switchPaper")}</Button>}
        </Banner>
      )}
      {!digital && !roundOpen && (
        <Banner tone="info" icon={<Lock />} title={t("banner.roundLockedTitle")} body={round.lockReason ? t("banner.roundLockedReason", { reason: round.lockReason }) : t("banner.roundLockedBody")} />
      )}
      {submitted && roundOpen && mode !== "final" && (
        <Banner tone="success" icon={<Lock />} title={t("banner.submittedTitle")} body={t("banner.submittedBody", { judge: slotName })}>
          {canUnlock && <Button size="sm" variant="secondary" onClick={() => setDialog("unlock")}><LockOpen />{t("unlock.cta")}</Button>}
        </Banner>
      )}
      {(submitted || (mode === "final" && data.roundSubmitted === 0)) && !roundOpen && canUnlock && (
        <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setDialog("unlock")}><LockOpen />{t("unlock.cta")}</Button></div>
      )}

      {criteria.length === 0 && (
        <Banner tone="warning" icon={<AlertTriangle />} title={t("noScheme.title")} body={t("noScheme.body")}>
          <Button asChild size="sm" variant="secondary" className="min-h-11"><Link href="/setup/events">{t("noScheme.action")}</Link></Button>
        </Banner>
      )}

      {criteria.length > 0 && (
      <div className="divide-y divide-border/70 rounded-[18px] border border-border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 p-2">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div role="radiogroup" aria-label={t("mode.label")} className="flex flex-1 gap-1 rounded-full bg-primary-soft/60 p-1">
              {MODES.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => pickMode(m)}
                  className={cn("press min-h-11 flex-1 whitespace-nowrap rounded-full px-3 text-sm font-semibold transition-colors sm:flex-none sm:px-4",
                    mode === m ? "bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-md" : "text-muted [@media(hover:hover)]:hover:text-primary")}>
                  {t(`mode.${m}`)}
                </button>
              ))}
            </div>
            <InfoHint>{t("mode.hint")}</InfoHint>
          </div>
          {mode !== "final" && judges}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 p-2 pl-3">
          <div className="flex min-w-0 items-center gap-3" role="progressbar" aria-valuemin={0} aria-valuemax={active.length} aria-valuenow={doneRows} aria-label={t("progressLabel")}>
            <span aria-hidden className="relative flex size-12 shrink-0 items-center justify-center rounded-full" style={{ background: `conic-gradient(var(--primary) ${percent * 3.6}deg, var(--border) 0)` }}>
              <span className="nums flex size-9 items-center justify-center rounded-full bg-card text-[11px] font-bold text-primary">{percent}%</span>
            </span>
            <div className="min-w-0">
              <p className="nums text-sm font-bold" aria-live="polite">{t("progress", { done: doneRows, total: active.length })}</p>
              <p className="text-xs text-muted" aria-live="polite">{pendingSaves > 0 ? t("saving") : t("saved")}</p>
            </div>
          </div>
          <dl className="flex flex-wrap gap-2 text-xs font-semibold">
            {([["present", rows.filter((r) => attendance[r.seatId] === "PRESENT").length, "bg-success-soft text-success"],
              ["absent", rows.length - active.length, "bg-danger-soft text-danger"],
              ["unset", rows.filter((r) => attendance[r.seatId] === "UNKNOWN").length, "bg-primary-soft text-primary"]] as const).map(([key, n, tone]) => (
              <div key={key} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1.5", tone)}>
                <dt>{t(`stat.${key}`)}</dt>
                <dd className="nums text-sm font-bold">{n}</dd>
              </div>
            ))}
          </dl>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {!readOnly && !canSubmit && mode !== "final" && (completeness.missing.length > 0 || undecided > 0 || hasInvalid) && (
              <InfoHint>{hasInvalid ? t("hint.invalid") : undecided > 0 ? t("hint.undecided", { count: undecided }) : t("hint.missing", { count: incompleteRows.size })}</InfoHint>
            )}
            {submitted && mode !== "final" && (
              <Button variant={checkMode ? "primary" : "secondary"} className="min-h-11 rounded-full" aria-pressed={checkMode} onClick={() => setCheckMode((v) => !v)}>
                <ScanEye />{t("check.toggle")}
              </Button>
            )}
            {canLock && roundOpen && (mode === "final" ? completeness.complete && active.length > 0 && pendingSaves === 0 : data.roundSubmitted > 0) && (
              <Button variant={mode === "final" ? "primary" : "secondary"} className="min-h-11 rounded-full" onClick={() => setDialog("lock")}><Lock />{t("lock.cta")}</Button>
            )}
            {!readOnly && mode !== "final" && (
              <Button ref={submitRef} className="min-h-11 rounded-full" disabled={!canSubmit} onClick={() => setDialog("submit")}><Send />{t("submit.cta")}</Button>
            )}
          </div>
        </div>
      </div>
      )}
      {criteria.length === 0 && judges}

      {checkMode && <p className="rounded-[8px] bg-info-soft px-3 py-2 text-sm text-info">{t("check.help")}</p>}

      {criteria.length > 0 && <KeyboardGrid
        label={t("grid.participant")}
        rows={rows}
        columns={columns}
        getRowId={(r) => r.seatId}
        rowHeaderLabel={t("grid.participant")}
        rowHeader={(r) => (
          <span className="flex min-w-0 items-center gap-3 py-1 sm:min-w-44">
            <span className="nums hidden size-9 shrink-0 sm:flex items-center justify-center rounded-full bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-xs font-bold text-white shadow-sm">{r.seatNumber}</span>
            <span>
              <span className="block break-words font-bold leading-5 sm:whitespace-nowrap">{r.name}</span>
              <span className="nums block text-xs font-normal text-muted">{r.indexNumber}</span>
            </span>
          </span>
        )}
        rowClassName={(r) => (isAbsent(r) ? "bg-border/30 text-muted" : undefined)}
        extraColumns={extraColumns}
        isReadOnly={(r, col) => isAbsent(r) || (col.id !== "check" && readOnly)}
        cellLabel={(r, col) => (checkMode ? t("grid.recheckFor", { name: r.name }) : t("grid.cellLabel", { name: r.name, criterion: typedColumns.find((c) => c.id === col.id)?.name ?? "" }))}
        enterMode="right-then-down"
        onFinished={() => submitRef.current?.focus()}
        onInvalidChange={(r, col, e) => col.id !== "check" && setInvalidCells((prev) => {
          const next = new Set(prev);
          const k = `${r.seatId}:${col.id}`;
          if (e) next.add(k); else next.delete(k);
          return next;
        })}
        onCommit={(r, col, v) => {
          if (col.id !== "check") return onCommit(r, typedColumns.find((c) => c.id === col.id)!, v);
          setCheckText((p) => ({ ...p, [r.seatId]: v }));
        }}
        tableClassName="min-w-[640px]"
      />}

      <Dialog
        open={dialog === "submit"} onOpenChange={(o) => !o && setDialog(null)} size="lg"
        title={t("submit.title")} description={t("submit.warning")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>{t("cancel")}</Button>
            <Button loading={busy} onClick={() => { if (judgeId) void run(() => guard(() => submitSheet({ roundId: round.id, judgeId })), t("submit.done")).then(() => setDialog(null)).catch(() => undefined); }}>
              <CheckCheck />{t("submit.confirm")}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm font-medium">{t("submit.summary", { present: active.length, absent: rows.length - active.length })}</p>
        <div className="max-h-72 overflow-y-auto rounded-[8px] border border-border">
          <table className="w-full text-sm">
            <tbody>
              {rows.map((r) => (
                <tr key={r.seatId} className="border-b border-border last:border-0">
                  <td className="nums px-3 py-2 text-muted">{r.seatNumber}</td>
                  <td className="px-3 py-2">{r.name}</td>
                  <td className="nums px-3 py-2 text-right font-semibold">
                    {attendance[r.seatId] === "ABSENT" ? <span className="font-normal text-muted">{t("grid.absent")}</span> : (mode === "final" ? text[r.seatId]?.FINAL : savedTotals[r.seatId])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Dialog>

      <ReasonDialog
        open={dialog === "unlock"} onOpenChange={(o) => !o && setDialog(null)} variant="danger"
        title={t("unlock.title")} confirmLabel={t("unlock.confirm")} minLength={3}
        description={<>{t("unlock.body")}{(round.approved || round.hasAdvancement) && <strong className="mt-2 block text-warning">{t("unlock.downstream")}</strong>}</>}
        onSubmit={(reason) => run(() => guard(() => unlockSheet({ roundId: round.id, judgeId: mode === "final" && data.roundSubmitted === 0 ? "FINAL" : judgeId!, reason })), t("unlock.done"))}
      />

      {mode !== "final" && data.roundSubmitted < data.roundAssigned ? (
        <ReasonDialog
          open={dialog === "lock"} onOpenChange={(o) => !o && setDialog(null)}
          title={t("lock.title")} confirmLabel={t("lock.confirm")}
          description={t("lock.missing", { count: data.roundAssigned - data.roundSubmitted })}
          onSubmit={(reason) => run(() => guard(() => lockRound({ roundId: round.id, reason })), t("lock.done"))}
        />
      ) : (
        <ConfirmDialog
          open={dialog === "lock"} onOpenChange={(o) => !o && setDialog(null)}
          title={t("lock.title")} description={t("lock.body")} confirmLabel={t("lock.confirm")}
          onConfirm={() => run(() => guard(() => lockRound({ roundId: round.id })), t("lock.done"))}
        />
      )}

      <ReasonDialog
        open={dialog === "paper"} onOpenChange={(o) => !o && setDialog(null)}
        title={t("banner.switchTitle")} description={t("banner.switchBody")} confirmLabel={t("banner.switchPaper")}
        onSubmit={(reason) => run(() => guard(() => switchRoundToPaper({ roundId: round.id, reason })), t("banner.switched"))}
      />
    </div>
  );
}

function Banner({ tone, icon, title, body, children }: { tone: "warning" | "info" | "success"; icon: React.ReactNode; title: string; body: string; children?: React.ReactNode }) {
  const c = tone === "warning" ? "bg-warning-soft text-warning" : tone === "info" ? "bg-info-soft text-info" : "bg-success-soft text-success";
  return (
    <div className={`flex flex-col gap-3 rounded-[12px] px-4 py-3 sm:flex-row sm:items-center ${c}`}>
      <span className="[&_svg]:size-5" aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-foreground/80">{body}</p>
      </div>
      {children}
    </div>
  );
}
