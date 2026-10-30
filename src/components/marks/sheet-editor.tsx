"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCheck, Lock, LockOpen, ScanEye, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { sheetCompleteness } from "@/domain";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ReasonDialog } from "@/components/reason-dialog";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Card } from "@/components/ui/card";
import { lockRound, saveMark, setAttendance, submitSheet, switchRoundToPaper, unlockSheet } from "@/server/actions/marks";
import type { SheetData } from "@/server/queries/marks";
import { cellError, cellNumber, MarkGrid, rowTotalOf, type CellText } from "./mark-grid";

type Att = SheetData["rows"][number]["attendance"];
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

  const onChange = (seatId: string, criterionId: string, value: string) =>
    setText((p) => ({ ...p, [seatId]: { ...p[seatId], [criterionId]: value } }));

  const onCommit = async (seatId: string, criterionId: string) => {
    if (!judgeId) return;
    const c = criteria.find((x) => x.id === criterionId);
    if (!c) return;
    const value = (text[seatId]?.[criterionId] ?? "").trim();
    const before = saved.current[seatId]?.[criterionId] ?? "";
    if (value === before || cellError(value, c)) return; // invalid cells stay red, nothing is sent
    const key = `${seatId}:${criterionId}`;
    const version = (versions.current.get(key) ?? 0) + 1;
    versions.current.set(key, version);

    // Optimistic: assume it saves; roll back to the last confirmed text if not.
    saved.current[seatId] = { ...saved.current[seatId], [criterionId]: value };
    if (value !== "" && attendance[seatId] === "UNKNOWN") setAtt((p) => ({ ...p, [seatId]: "PRESENT" }));
    setPendingSaves((n) => n + 1);
    const res = await guard(() => saveMark({ roundId: round.id, judgeId, seatId, criterionId, value: cellNumber(value) }));
    setPendingSaves((n) => n - 1);
    if (res?.ok) return;
    if (versions.current.get(key) !== version) return; // a newer edit owns this cell now
    saved.current[seatId] = { ...saved.current[seatId], [criterionId]: before };
    setText((p) => ({ ...p, [seatId]: { ...p[seatId], [criterionId]: before } }));
    if (res) toast.error(err(res));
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
        return [c.id, cellError(v, c) ? null : cellNumber(v)];
      }));
    }
    return sheetCompleteness(active.map((r) => r.seatId), criteria.map((c) => c.id), byRow);
  }, [active, criteria, text]);
  const incompleteRows = new Set(completeness.missing.map((m) => m.participantId));
  const doneRows = active.length - incompleteRows.size;
  const undecided = rows.filter((r) => attendance[r.seatId] === "UNKNOWN" && incompleteRows.has(r.seatId)).length;
  const hasInvalid = rows.some((r) => criteria.some((c) => cellError(text[r.seatId]?.[c.id] ?? "", c)));
  const canSubmit = !readOnly && completeness.complete && active.length > 0 && !hasInvalid && pendingSaves === 0;
  const savedTotals = Object.fromEntries(rows.map((r) => [r.seatId, rowTotalOf(text[r.seatId], criteria)]));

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

      <MarkGrid
        rows={rows} criteria={criteria} text={text} readOnly={readOnly}
        checkMode={checkMode} checkText={checkText} savedTotals={savedTotals} attendance={attendance}
        onChange={onChange} onCommit={onCommit} onAttendance={onAttendance}
        onCheckChange={(id, v) => setCheckText((p) => ({ ...p, [id]: v }))}
        onFinished={() => submitRef.current?.focus()}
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
                    {attendance[r.seatId] === "ABSENT" ? <span className="font-normal text-muted">{t("grid.absent")}</span> : rowTotalOf(text[r.seatId], criteria)}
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
