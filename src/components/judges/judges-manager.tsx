"use client";

import * as React from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowRight, Gavel, KeyRound, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { EmptyState } from "@/components/states";
import { Pill, type Tone } from "@/components/status-badge";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { localized } from "@/lib/i18n/localized";
import { assignJudge, changeSlot, deleteJudge, revokeAccessCode, unassignJudge, type JudgeResult } from "@/lib/api/judges";
import type { CodeState, JudgeView, RoundJudgeSetup } from "@/lib/api/judges";
import { AutoRefresh } from "./auto-refresh";
import { CodeDialog } from "./code-dialog";
import { JudgeFormDialog, type JudgeFormValue } from "./judge-form-dialog";
import { RoundsSetup } from "./rounds-setup";

const CODE_TONE: Record<CodeState, Tone> = { NONE: "neutral", ACTIVE: "success", UPCOMING: "info", EXPIRED: "warning", REVOKED: "danger" };
const SHEET_TONE: Record<string, Tone> = { NONE: "neutral", DRAFT: "primary", SUBMITTED: "success" };

export function JudgesManager({
  judges, rounds, codeWindow, canManage,
}: { judges: JudgeView[]; rounds: RoundJudgeSetup[]; codeWindow: { from: string; until: string }; canManage: boolean }) {
  const t = useTranslations("judges");
  const [tab, setTab] = React.useState("judges");
  const [form, setForm] = React.useState<{ open: boolean; value: JudgeFormValue | null; n: number }>({ open: false, value: null, n: 0 });
  const openForm = (value: JudgeFormValue | null) => setForm((f) => ({ open: true, value, n: f.n + 1 }));
  const [codeFor, setCodeFor] = React.useState<{ id: string; name: string } | null>(null);
  const [removing, setRemoving] = React.useState<JudgeView | null>(null);
  const [revoking, setRevoking] = React.useState<JudgeView | null>(null);

  const fail = (res: Extract<JudgeResult, { ok: false }>) => toast.error(t(`errors.${res.error}`));

  return (
    <div className="space-y-4 pb-6">
      <AutoRefresh />
      <Tabs value={tab} onValueChange={setTab} items={[{ value: "judges", label: t("tabs.judges"), count: judges.length }, { value: "rounds", label: t("tabs.rounds"), count: rounds.length }]}>
        <TabsContent value="judges">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted">{t("progress.live")}</p>
            {canManage && <Button onClick={() => openForm(null)}><Plus aria-hidden /> {t("add")}</Button>}
          </div>
          {judges.length === 0 ? (
            <EmptyState icon={<Gavel />} title={t("emptyTitle")} description={t("emptyDesc")} actions={canManage ? <Button onClick={() => openForm(null)}><Plus aria-hidden /> {t("add")}</Button> : undefined} />
          ) : (
            <ul className="grid items-start gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {judges.map((j) => (
                <JudgeCard
                  key={j.id}
                  judge={j}
                  rounds={rounds}
                  onEdit={() => openForm({ id: j.id, name: j.name, title: j.title ?? "", phone: j.phone ?? "", email: j.email ?? "" })}
                  onDelete={() => setRemoving(j)}
                  onCode={() => setCodeFor({ id: j.id, name: j.name })}
                  onRevoke={() => setRevoking(j)}
                  onFail={fail}
                />
              ))}
            </ul>
          )}
        </TabsContent>
        <TabsContent value="rounds">
          <RoundsSetup rounds={rounds} />
        </TabsContent>
      </Tabs>

      <Link href="/competition/print" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted [@media(hover:hover)]:hover:text-foreground">
        {t("next")} <ArrowRight className="size-4" aria-hidden />
      </Link>

      <JudgeFormDialog key={form.n} open={form.open} onOpenChange={(o) => setForm((f) => ({ ...f, open: o }))} value={form.value} />
      <CodeDialog key={codeFor?.id ?? "none"} judge={codeFor} window={codeWindow} onClose={() => setCodeFor(null)} />

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => { if (!o) setRemoving(null); }}
        title={removing ? t("delete.title", { name: removing.name }) : ""}
        description={t("delete.desc")}
        confirmLabel={t("delete.confirm")}
        variant="danger"
        onConfirm={async () => {
          if (!removing) return;
          const res = await deleteJudge({ id: removing.id });
          if (!res.ok) { fail(res); throw new Error(res.error); }
        }}
      />
      <ConfirmDialog
        open={!!revoking}
        onOpenChange={(o) => { if (!o) setRevoking(null); }}
        title={revoking ? t("code.revokeTitle", { name: revoking.name }) : ""}
        description={t("code.revokeDesc")}
        confirmLabel={t("code.revoke")}
        variant="danger"
        onConfirm={async () => {
          if (!revoking) return;
          const res = await revokeAccessCode({ judgeId: revoking.id });
          if (!res.ok) { fail(res); throw new Error(res.error); }
          toast.success(t("code.revoked"));
        }}
      />
    </div>
  );
}

function JudgeCard({
  judge, rounds, onEdit, onDelete, onCode, onRevoke, onFail,
}: {
  judge: JudgeView; rounds: RoundJudgeSetup[]; onEdit: () => void; onDelete: () => void; onCode: () => void; onRevoke: () => void;
  onFail: (r: Extract<JudgeResult, { ok: false }>) => void;
}) {
  const t = useTranslations("judges");
  const locale = useLocale();
  const fmt = useFormatter();
  const [pending, start] = React.useTransition();
  const [pick, setPick] = React.useState("");
  const free = rounds.filter((r) => !judge.assignments.some((a) => a.round.id === r.id) && r.status !== "LOCKED" && r.status !== "PUBLISHED");
  const total = judge.assignments.length;
  const pct = total ? Math.round((judge.submitted / total) * 100) : 0;
  const when = (iso: string) => fmt.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const short = (iso: string) => fmt.dateTime(new Date(iso), { weekday: "short", hour: "numeric", minute: "2-digit" });
  const roundName = (r: RoundJudgeSetup | JudgeView["assignments"][number]["round"]) =>
    `${localized(locale, r.competition.name, r.competition.nameTa)} · ${localized(locale, r.category.name, r.category.nameTa)} · ${r.label}`;
  const active = judge.code.state === "ACTIVE" || judge.code.state === "UPCOMING";
  const code = t(`code.state.${judge.code.state}`);

  const assign = () =>
    start(async () => {
      const res = await assignJudge({ judgeId: judge.id, roundId: pick });
      if (!res.ok) return onFail(res);
      setPick("");
    });

  return (
    <li>
      <Card className="overflow-hidden p-0">
        <div className="flex items-center gap-3 bg-gradient-to-br from-primary-soft to-transparent py-2 pl-3 pr-1">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-sm font-bold text-white shadow-sm">
            {judge.name.split(/[\s.]+/).filter(Boolean).slice(-2).map((w) => [...w][0]).join("").toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold" title={judge.name}>{judge.name}</p>
            <p className="truncate text-xs text-muted" title={[judge.title, judge.phone, judge.email].filter(Boolean).join(", ")}>{[judge.title, judge.phone ?? judge.email].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex shrink-0">
            <Button variant="ghost" size="icon" className="size-11" aria-label={`${t("form.editTitle")}: ${judge.name}`} onClick={onEdit}><Pencil aria-hidden /></Button>
            <Button variant="ghost" size="icon" className="size-11 text-danger" aria-label={`${t("delete.confirm")}: ${judge.name}`} onClick={onDelete}><Trash2 aria-hidden /></Button>
          </div>
        </div>

        {total > 0 && <div className="flex items-center gap-2 px-3 py-1.5">
          <div role="progressbar" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={judge.submitted} aria-label={t("progress.label")} className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
            <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
          </div>
          <span className="nums text-xs font-semibold text-muted" title={t("progress.label")}>{t("progress.value", { submitted: judge.submitted, assigned: total })}</span>
        </div>}

        {total > 0 && (
          <ul className="divide-y divide-border/60 px-3">
            {judge.assignments.map((a) => (
              <AssignmentRow key={`${a.id}-${a.slot}`} a={a} name={roundName(a.round)}
                title={localized(locale, a.round.competition.name, a.round.competition.nameTa)}
                detail={[localized(locale, a.round.category.name, a.round.category.nameTa), a.round.label].join(" · ")}
                when={[a.round.scheduledAt ? short(a.round.scheduledAt) : null, a.round.room?.name].filter(Boolean).join(" · ")} onFail={onFail} />
            ))}
          </ul>
        )}

        <div className="flex items-center gap-2 px-3 py-2">
          <Select aria-label={t("assign.title")} className="h-11 min-w-0 flex-1 text-sm" value={pick} disabled={pending || free.length === 0} onChange={(e) => setPick(e.target.value)}>
            <option value="">{free.length === 0 ? t("assign.none") : `+ ${t("assign.title")}`}</option>
            {free.map((r) => <option key={r.id} value={r.id}>{roundName(r)}</option>)}
          </Select>
          {pick && <Button className="min-h-11" loading={pending} onClick={assign}>{t("assign.button")}</Button>}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border bg-background/60 py-1.5 pl-3 pr-1.5">
          <div className="min-w-0" title={judge.code.lastUsedAt ? t("code.lastUsed", { when: when(judge.code.lastUsedAt) }) : undefined}>
            <Pill tone={CODE_TONE[judge.code.state]}>{code}</Pill>
            {judge.code.validUntil && judge.code.state !== "NONE" && <p className="nums truncate text-[11px] text-muted">{t("code.until", { when: when(judge.code.validUntil) })}</p>}
          </div>
          <div className="flex shrink-0 gap-1">
            {active && <Button variant="ghost" className="min-h-11 px-3" onClick={onRevoke}>{t("code.revoke")}</Button>}
            <Button variant="ghost" className="min-h-11 px-3 text-primary" onClick={onCode}><KeyRound aria-hidden /> {judge.code.state === "NONE" ? t("code.generate") : t("code.regenerate")}</Button>
          </div>
        </div>
      </Card>
    </li>
  );
}

function AssignmentRow({ a, name, title, detail, when, onFail }: {
  a: JudgeView["assignments"][number]; name: string; title: string; detail: string; when: string; onFail: (r: Extract<JudgeResult, { ok: false }>) => void;
}) {
  const t = useTranslations("judges");
  const [pending, start] = React.useTransition();
  const [slot, setSlot] = React.useState(String(a.slot));
  const submitted = a.sheet === "SUBMITTED";

  const commitSlot = () => {
    const n = Number(slot);
    if (!Number.isInteger(n) || n < 1 || n === a.slot) { setSlot(String(a.slot)); return; }
    start(async () => {
      const res = await changeSlot({ assignmentId: a.id, slot: n });
      if (!res.ok) { setSlot(String(a.slot)); onFail(res); }
    });
  };
  const remove = () => start(async () => { const res = await unassignJudge({ assignmentId: a.id }); if (!res.ok) onFail(res); });

  return (
    <li className="flex items-center gap-2 py-1">
      {/* the judge's number on this round's mark sheet; tap to change */}
      <label className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-primary-soft text-xs font-bold text-primary focus-within:ring-2 focus-within:ring-primary">
        <span aria-hidden>J</span>
        <input
          aria-label={t("assign.changeSlot", { round: name })}
          className="nums w-3.5 bg-transparent text-base font-bold outline-none disabled:opacity-60"
          inputMode="numeric"
          pattern="[0-9]*"
          value={slot}
          disabled={pending || submitted}
          onChange={(e) => setSlot(e.target.value.replace(/\D/g, "").slice(0, 2))}
          onBlur={commitSlot}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        />
      </label>
      <div className="min-w-0 flex-1" title={`${name}${when ? ` · ${when}` : ""} · ${t(`source.${a.round.markSource}`)}`}>
        <p className="truncate text-sm font-semibold">{title} <span className="font-normal text-muted">{detail}</span></p>
        <p className="nums truncate text-xs text-muted">{when}{a.round.markSource === "DIGITAL" ? ` · ${t("source.DIGITAL")}` : ""}</p>
      </div>
      {a.sheet !== "NONE" && <Pill tone={SHEET_TONE[a.sheet]}>{t(`sheet.${a.sheet}`)}</Pill>}
      <Button variant="ghost" size="icon" className="-mr-2 size-11 shrink-0 text-muted" disabled={pending || a.sheet !== "NONE"} aria-label={t("assign.remove", { round: name })} onClick={remove}><X aria-hidden /></Button>
    </li>
  );
}
