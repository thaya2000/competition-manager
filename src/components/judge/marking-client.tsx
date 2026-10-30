"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Lock, Table2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { submitJudgeSheet } from "@/server/actions/judge";
import { cn } from "@/lib/utils";
import { haptic } from "./haptics";
import { blockingCount, missingMarks } from "./marking-utils";
import { MarksTable } from "./marks-table";
import { ParticipantPanel } from "./participant-panel";
import { ReviewPanel } from "./review-panel";
import { SaveBadge } from "./save-badge";
import { SubmitDialog } from "./submit-dialog";
import { SwipePager } from "./swipe-pager";
import { useDraftSaver, type Fatal } from "./use-draft-saver";
import type { JudgeMarkingData, JudgeSeat } from "./types";

type View = "focus" | "table" | "review";

export function MarkingClient({ data }: { data: JudgeMarkingData }) {
  const t = useTranslations("judge.marking");
  const ts = useTranslations("judge.submit");
  const tsess = useTranslations("judge.session");
  const f = useFormatter();
  const router = useRouter();
  const { criteria } = data;

  const [seats, setSeats] = useState<JudgeSeat[]>(data.seats);
  const [index, setIndex] = useState(() => {
    const firstOpen = data.seats.findIndex((s) => s.attendance !== "ABSENT" && missingMarks(s, criteria) > 0);
    return data.editable && firstOpen >= 0 ? firstOpen : 0;
  });
  const [view, setView] = useState<View>("focus");
  const [lockedLocal, setLockedLocal] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const readOnly = !data.editable || lockedLocal || submitted;
  const onFatal = useCallback(
    (e: Fatal) => {
      if (e === "session") setSessionEnded(true);
      else {
        setLockedLocal(true);
        router.refresh();
      }
    },
    [router],
  );
  const saver = useDraftSaver(data.roundId, !readOnly, onFatal);

  const patch = useCallback((seatId: string, fn: (s: JudgeSeat) => JudgeSeat) => {
    setSeats((all) => all.map((s) => (s.seatId === seatId ? fn(s) : s)));
  }, []);

  const setMark = useCallback(
    (seatId: string, criterionId: string, v: number | null) => {
      const before = seats.find((s) => s.seatId === seatId);
      patch(seatId, (s) => {
        const marks = { ...s.marks };
        if (v === null) delete marks[criterionId];
        else marks[criterionId] = v;
        return { ...s, marks, attendance: v !== null && s.attendance === "UNKNOWN" ? "PRESENT" : s.attendance };
      });
      saver.queue(`${seatId}|m|${criterionId}`, { seatId, criterionId, value: v });
      if (before && v !== null && before.marks[criterionId] === undefined && missingMarks(before, criteria) === 1) haptic("success");
    },
    [seats, patch, saver, criteria],
  );

  const setAttendance = useCallback(
    (seatId: string, a: "PRESENT" | "ABSENT") => {
      patch(seatId, (s) => ({ ...s, attendance: a }));
      saver.queue(`${seatId}|a`, { seatId, attendance: a });
      haptic("tick");
    },
    [patch, saver],
  );

  const setNote = useCallback(
    (seatId: string, note: string) => {
      patch(seatId, (s) => ({ ...s, note }));
      saver.queue(`${seatId}|n`, { seatId, note });
    },
    [patch, saver],
  );

  const go = useCallback((n: number) => setIndex(Math.min(seats.length - 1, Math.max(0, n))), [seats.length]);

  useEffect(() => {
    if (view !== "focus") return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, index, go]);

  const blocked = useMemo(() => blockingCount(seats, criteria), [seats, criteria]);
  const marked = seats.filter((s) => s.attendance === "PRESENT").length;

  async function doSubmit() {
    setBusy(true);
    setSubmitError(null);
    try {
      const saved = await saver.drain();
      if (!saved) {
        setSubmitError(ts("errors.generic"));
        return;
      }
      const res = await submitJudgeSheet({ roundId: data.roundId });
      if (res.ok) {
        haptic("success");
        setSubmitted(true);
        setConfirm(false);
        router.refresh();
      } else {
        haptic("error");
        if (res.error === "session") setSessionEnded(true);
        setSubmitError(ts(`errors.${res.error === "invalid" ? "generic" : res.error}`));
      }
    } catch {
      setSubmitError(ts("errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header className="pt-safe shrink-0 px-4">
      <div className="flex items-center justify-between gap-2 py-1">
        <Link href="/judge/rounds" className="press -ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-medium text-primary">
          <ChevronLeft className="size-5" aria-hidden />
          {t("back")}
        </Link>
        <SaveBadge state={saver.state} unsaved={saver.unsaved} onRetry={saver.flushNow} />
      </div>
      <div className="pb-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          {data.category}
          {data.room ? ` · ${data.room}` : ""}
          {data.scheduledAt ? ` · ${f.dateTime(new Date(data.scheduledAt), { hour: "numeric", minute: "2-digit" })}` : ""}
        </p>
        <h1 className="text-xl font-semibold leading-tight">
          {data.competition} <span className="font-normal text-muted">· {data.roundLabel}</span>
        </h1>
      </div>
      <div role="tablist" className="mb-2 flex gap-1 rounded-2xl border border-border bg-card p-1">
        <Tab active={view === "focus"} onClick={() => setView("focus")} icon={<Users className="size-4" aria-hidden />} label={t("viewFocus")} />
        <Tab active={view === "table"} onClick={() => setView("table")} icon={<Table2 className="size-4" aria-hidden />} label={t("viewTable")} className="hidden md:flex" />
        <Tab
          active={view === "review"}
          onClick={() => setView("review")}
          icon={<ClipboardCheck className="size-4" aria-hidden />}
          label={t("viewReview")}
          badge={!readOnly && blocked > 0 ? blocked : undefined}
        />
      </div>
      {readOnly && (
        <p role="status" className="mb-2 flex items-center gap-2 rounded-xl bg-success-soft px-3 py-2 text-sm font-medium text-success">
          <Lock className="size-4 shrink-0" aria-hidden />
          {data.roundClosed && !submitted && !data.submittedAt ? t("readOnlyClosed") : t("readOnlySubmitted")}
        </p>
      )}
    </header>
  );

  if (sessionEnded) {
    return (
      <main className="mx-auto flex h-app max-w-md items-center px-4">
        <div className="w-full rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <h1 className="text-2xl font-semibold">{tsess("endedTitle")}</h1>
          <p className="mt-2 text-muted">{tsess("endedDesc")}</p>
          <Button asChild size="lg" className="mt-5 h-12 w-full">
            <a href="/judge">{tsess("signInAgain")}</a>
          </Button>
        </div>
      </main>
    );
  }

  if (submitted) {
    return (
      <main className="mx-auto flex h-app max-w-md items-center px-4">
        <div className="animate-in w-full rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-success-soft text-success">
            <CheckCircle2 className="size-9" aria-hidden />
          </div>
          <h1 className="text-2xl font-semibold">{ts("doneTitle")}</h1>
          <p className="mt-2 text-muted">{ts("doneDesc")}</p>
          <Button asChild size="lg" className="mt-5 h-12 w-full">
            <Link href="/judge/rounds">{ts("backToRounds")}</Link>
          </Button>
        </div>
      </main>
    );
  }

  const seat = seats[index];
  const atEnd = index === seats.length - 1;

  return (
    <main className="mx-auto flex h-app w-full max-w-3xl flex-col">
      {header}

      {seats.length === 0 ? (
        <div className="px-4">
          <EmptyState icon={<Users />} title={t("noParticipants")} description={t("noParticipantsDesc")} />
        </div>
      ) : view === "focus" && seat ? (
        <>
          <div className="mx-4 mb-2 h-1.5 shrink-0 overflow-hidden rounded-full bg-border" aria-hidden>
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${((index + 1) / seats.length) * 100}%` }} />
          </div>
          <div className="flex shrink-0 items-center gap-3 px-4 pb-2">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">{t("jumpTo")}</span>
              <select
                value={index}
                onChange={(e) => go(Number(e.target.value))}
                className="nums min-h-11 w-full appearance-none rounded-xl border border-border bg-card py-1 pl-3 pr-8 text-sm font-semibold"
              >
                {seats.map((s, i) => (
                  <option key={s.seatId} value={i}>
                    {i + 1}. {s.name}
                  </option>
                ))}
              </select>
              <ChevronRight className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 rotate-90 text-muted" aria-hidden />
            </label>
            <span className="nums shrink-0 text-sm font-semibold text-muted">{t("participantOf", { n: index + 1, total: seats.length })}</span>
          </div>

          <SwipePager index={index} count={seats.length} onIndexChange={go}>
            <ParticipantPanel
              key={seat.seatId}
              seat={seat}
              criteria={criteria}
              readOnly={readOnly}
              onMark={(cid, v) => setMark(seat.seatId, cid, v)}
              onAttendance={(a) => setAttendance(seat.seatId, a)}
              onNote={(v) => setNote(seat.seatId, v)}
            />
          </SwipePager>

          <nav className="glass flex shrink-0 gap-3 border-t border-border px-4 pb-safe pt-3" aria-label={t("jumpTo")}>
            <Button variant="secondary" size="lg" className="h-14 flex-1 rounded-2xl" disabled={index === 0} onClick={() => go(index - 1)}>
              <ChevronLeft aria-hidden />
              {t("previous")}
            </Button>
            {atEnd ? (
              <Button size="lg" className="h-14 flex-1 rounded-2xl" onClick={() => setView("review")}>
                {t("review")}
                <ChevronRight aria-hidden />
              </Button>
            ) : (
              <Button size="lg" className="h-14 flex-1 rounded-2xl" onClick={() => go(index + 1)}>
                {t("next")}
                <ChevronRight aria-hidden />
              </Button>
            )}
          </nav>
        </>
      ) : view === "table" ? (
        <MarksTable seats={seats} criteria={criteria} readOnly={readOnly} onMark={setMark} onAttendance={setAttendance} />
      ) : (
        <ReviewPanel
          seats={seats}
          criteria={criteria}
          readOnly={readOnly}
          onFix={(i) => {
            go(i);
            setView("focus");
          }}
          onSubmit={() => {
            setSubmitError(null);
            setConfirm(true);
          }}
        />
      )}

      <SubmitDialog open={confirm} count={marked} busy={busy} error={submitError} onCancel={() => setConfirm(false)} onConfirm={doSubmit} />
    </main>
  );
}

function Tab({
  active,
  onClick,
  icon,
  label,
  badge,
  className,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "press flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold",
        active ? "bg-primary text-primary-fg shadow-sm" : "text-muted",
        className,
      )}
    >
      {icon}
      {label}
      {badge !== undefined && (
        <span className={cn("nums rounded-full px-1.5 text-xs", active ? "bg-white/25" : "bg-warning-soft text-warning")}>{badge}</span>
      )}
    </button>
  );
}
