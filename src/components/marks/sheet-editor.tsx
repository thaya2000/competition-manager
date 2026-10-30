"use client";

import * as React from "react";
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
import { Card } from "@/components/ui/card";
import { lockRound, saveMark, setAttendance, submitSheet, switchRoundToPaper, unlockSheet } from "@/server/actions/marks";
import type { SheetData } from "@/server/queries/marks";
import { AttendanceToggle } from "./attendance-toggle";

type CellText = Record<string, Record<string, string>>;
type Row = SheetData["rows"][number];
type Criterion = SheetData["criteria"][number];
type Att = Row["attendance"];
type Result = { ok: boolean; error?: string; detail?: string };

export function SheetEditor({
  data, canUnlock, canLock, canSwitch,
}: { data: SheetData; canUnlock: boolean; canLock: boolean; canSwitch: boolean }) {
  const t = useTranslations("marks");
  const router = useRouter();
  const { round, criteria, rows, judgeId } = data;

  const [text, setText] = React.useState<CellText>(() => {
    const o: CellText = {};
    for (const r of rows) o[r.seatId] = Object.fromEntries(Object.entries(r.marks).map(([k, v]) => [k, String(v)]));
    return o;
  });
  // Last text the server confirmed per cell: the rollback target and the "unchanged" check.
  const saved = React.useRef<CellText>(JSON.parse(JSON.stringify(text)) as CellText);
  const versions = React.useRef(new Map<string, number>());
  const [attendance, setAtt] = React.useState<Record<string, Att>>(() => Object.fromEntries(rows.map((r) => [r.seatId, r.attendance])));
  const [checkMode, setCheckMode] = React.useState(false);
  const [checkText, setCheckText] = React.useState<Record<string, string>>({});
  const [invalidCells, setInvalidCells] = React.useState<Set<string>>(() => new Set());
  const [pendingSaves, setPendingSaves] = React.useState(0);
  const [dialog, setDialog] = React.useState<null | "submit" | "unlock" | "lock" | "paper">(null);
  const [busy, startBusy] = React.useTransition();
  const submitRef = React.useRef<HTMLButtonElement>(null);

  const submitted = data.sheet?.status === "SUBMITTED";
  const roundOpen = round.status === "SEATED" || round.status === "MARKING";
  const digital = round.markSource === "DIGITAL";
  const readOnly = submitted || !roundOpen || digital || !judgeId;

  const err = (res: Result) => {
    const code = res.error ?? "UNKNOWN";
    const known = ["ABOVE_MAX", "NEGATIVE", "NOT_MULTIPLE_OF_STEP", "NOT_A_NUMBER", "DIGITAL_ROUND", "ROUND_CLOSED", "NOT_ASSIGNED", "ABSENT", "SHEET_LOCKED", "INCOMPLETE", "ATTENDANCE_UNSET", "NO_PRESENT", "REASON_REQUIRED", "NO_SUBMITTED", "NOT_SUBMITTED", "NOT_FOUND"];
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
    if (!judgeId) return;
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
    setText((p) => ({ ...p, [seatId]: { ...p[seatId], [criterionId]: value } }));
    if (value !== "" && attendance[seatId] === "UNKNOWN") setAtt((p) => ({ ...p, [seatId]: "PRESENT" }));
    setPendingSaves((n) => n + 1);
    const res = await guard(() => saveMark({ roundId: round.id, judgeId, seatId, criterionId, value: parseMarkText(value) }));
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
  const completeness = React.useMemo(() => {
    const byRow: Record<string, Record<string, number | null>> = {};
    for (const r of active) {
      byRow[r.seatId] = Object.fromEntries(criteria.map((c) => {
        const v = text[r.seatId]?.[c.id] ?? "";
        return [c.id, markCellError(v, c) ? null : parseMarkText(v)];
      }));
    }
    return sheetCompleteness(active.map((r) => r.seatId), criteria.map((c) => c.id), byRow);
  }, [active, criteria, text]);
  const incompleteRows = new Set(completeness.missing.map((m) => m.participantId));
  const doneRows = active.length - incompleteRows.size;
  const undecided = rows.filter((r) => attendance[r.seatId] === "UNKNOWN" && incompleteRows.has(r.seatId)).length;
  const hasInvalid = invalidCells.size > 0;
  const canSubmit = !readOnly && completeness.complete && active.length > 0 && !hasInvalid && pendingSaves === 0;
  const savedTotals = Object.fromEntries(rows.map((r) => [r.seatId, rowTotalFromText(text[r.seatId], criteria)]));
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
    : criteria.map((c) => ({
        id: c.id,
        header: <><span className="block text-foreground">{c.name}</span><span className="nums normal-case">{t("grid.max", { max: c.max })}</span></>,
        inputMode: "decimal" as const,
        getValue: (r: Row) => text[r.seatId]?.[c.id] ?? "",
        validate: (v: string) => markError(v, c),
        className: "text-center",
      }));
  const extraColumns: GridExtraColumn<Row>[] = [
    {
      id: "attendance", position: "before", header: t("grid.attendance"),
      render: (r) => <AttendanceToggle name={r.name} value={attendance[r.seatId]} disabled={readOnly} onChange={(next) => void onAttendance(r.seatId, next)} />,
    },
    {
      id: "total", header: t("grid.total"), className: "nums text-right text-base font-semibold",
      render: (r) => {
        const has = criteria.some((c) => (text[r.seatId]?.[c.id] ?? "").trim() !== "");
        return (
          <>
            {isAbsent(r) || !has ? <span className="text-muted">–</span> : savedTotals[r.seatId].toFixed(2).replace(/\.00$/, "")}
            {readOnly && !isAbsent(r) && <Lock className="ml-1.5 inline size-3.5 text-muted" aria-hidden />}
          </>
        );
      },
    },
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
    <div className="space-y-4">
      {digital && (
        <Banner tone="warning" icon={<AlertTriangle />} title={t("banner.digitalTitle")} body={t("banner.digitalBody")}>
          {canSwitch && <Button size="sm" variant="secondary" onClick={() => setDialog("paper")}>{t("banner.switchPaper")}</Button>}
        </Banner>
      )}
      {!digital && !roundOpen && (
        <Banner tone="info" icon={<Lock />} title={t("banner.roundLockedTitle")} body={round.lockReason ? t("banner.roundLockedReason", { reason: round.lockReason }) : t("banner.roundLockedBody")} />
      )}
      {submitted && roundOpen && (
        <Banner tone="success" icon={<Lock />} title={t("banner.submittedTitle")} body={t("banner.submittedBody", { judge: slotName })}>
          {canUnlock && <Button size="sm" variant="secondary" onClick={() => setDialog("unlock")}><LockOpen />{t("unlock.cta")}</Button>}
        </Banner>
      )}
      {submitted && !roundOpen && canUnlock && (
        <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setDialog("unlock")}><LockOpen />{t("unlock.cta")}</Button></div>
      )}

      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="nums text-sm font-semibold" aria-live="polite">{t("progress", { done: doneRows, total: active.length })}</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-border" role="progressbar" aria-valuemin={0} aria-valuemax={active.length} aria-valuenow={doneRows} aria-label={t("progressLabel")}>
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${active.length ? (doneRows / active.length) * 100 : 0}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted" aria-live="polite">
            {pendingSaves > 0 ? t("saving") : t("saved")}
            {rows.length - active.length > 0 && ` · ${t("absentCount", { count: rows.length - active.length })}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {submitted && (
            <Button size="lg" variant={checkMode ? "primary" : "secondary"} aria-pressed={checkMode} onClick={() => setCheckMode((v) => !v)}>
              <ScanEye />{t("check.toggle")}
            </Button>
          )}
          {canLock && roundOpen && data.roundSubmitted > 0 && (
            <Button size="lg" variant="secondary" onClick={() => setDialog("lock")}><Lock />{t("lock.cta")}</Button>
          )}
          {!readOnly && (
            <Button ref={submitRef} size="lg" disabled={!canSubmit} onClick={() => setDialog("submit")}><Send />{t("submit.cta")}</Button>
          )}
        </div>
      </Card>

      {!readOnly && !canSubmit && (completeness.missing.length > 0 || undecided > 0 || hasInvalid) && (
        <p className="text-xs text-muted">
          {hasInvalid ? t("hint.invalid") : undecided > 0 ? t("hint.undecided", { count: undecided }) : t("hint.missing", { count: incompleteRows.size })}
        </p>
      )}

      {checkMode && <p className="rounded-[8px] bg-info-soft px-3 py-2 text-sm text-info">{t("check.help")}</p>}

      <KeyboardGrid
        label={t("grid.participant")}
        rows={rows}
        columns={columns}
        getRowId={(r) => r.seatId}
        rowHeaderLabel={t("grid.participant")}
        rowHeader={(r) => (
          <span className="flex min-w-44 items-baseline gap-3">
            <span className="nums text-muted">{r.seatNumber}</span>
            <span>
              <span className="block font-medium leading-tight">{r.name}</span>
              <span className="nums block text-xs font-normal text-muted">{r.indexNumber}</span>
            </span>
          </span>
        )}
        rowClassName={(r) => (isAbsent(r) ? "bg-border/30 text-muted" : undefined)}
        extraColumns={extraColumns}
        isReadOnly={(r, col) => isAbsent(r) || (col.id !== "check" && readOnly)}
        cellLabel={(r, col) => (checkMode ? t("grid.recheckFor", { name: r.name }) : t("grid.cellLabel", { name: r.name, criterion: criteria.find((c) => c.id === col.id)?.name ?? "" }))}
        enterMode="right-then-down"
        onFinished={() => submitRef.current?.focus()}
        onInvalidChange={(r, col, e) => col.id !== "check" && setInvalidCells((prev) => {
          const next = new Set(prev);
          const k = `${r.seatId}:${col.id}`;
          if (e) next.add(k); else next.delete(k);
          return next;
        })}
        onCommit={(r, col, v) => {
          if (col.id !== "check") return onCommit(r, criteria.find((c) => c.id === col.id)!, v);
          setCheckText((p) => ({ ...p, [r.seatId]: v }));
        }}
        tableClassName="min-w-[640px]"
      />

      <p className="text-sm text-muted">{submitted ? t("next.submitted") : t("next.entering")}</p>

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
                    {attendance[r.seatId] === "ABSENT" ? <span className="font-normal text-muted">{t("grid.absent")}</span> : rowTotalFromText(text[r.seatId], criteria)}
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
        onSubmit={(reason) => judgeId ? run(() => guard(() => unlockSheet({ roundId: round.id, judgeId, reason })), t("unlock.done")) : Promise.resolve()}
      />

      {data.roundSubmitted < data.roundAssigned ? (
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
