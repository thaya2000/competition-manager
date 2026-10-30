"use client";

import * as React from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowRight, Gavel, KeyRound, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { EmptyState } from "@/components/states";
import { Pill, type Tone } from "@/components/status-badge";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { localized } from "@/lib/i18n/localized";
import { assignJudge, changeSlot, deleteJudge, revokeAccessCode, unassignJudge, type JudgeResult } from "@/server/actions/judges";
import type { CodeState, JudgeView, RoundJudgeSetup } from "@/server/queries/judges";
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
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted">{t("progress.live")}</p>
            {canManage && <Button onClick={() => openForm(null)}><Plus aria-hidden /> {t("add")}</Button>}
          </div>
          {judges.length === 0 ? (
            <EmptyState icon={<Gavel />} title={t("emptyTitle")} description={t("emptyDesc")} actions={canManage ? <Button onClick={() => openForm(null)}><Plus aria-hidden /> {t("add")}</Button> : undefined} />
          ) : (
            <ul className="grid gap-4 xl:grid-cols-2">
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
  const roundName = (r: RoundJudgeSetup | JudgeView["assignments"][number]["round"]) => `${localized(locale, r.competition.name, r.competition.nameTa)} · ${r.label}`;
  const active = judge.code.state === "ACTIVE" || judge.code.state === "UPCOMING";

  const assign = () =>
    start(async () => {
      const res = await assignJudge({ judgeId: judge.id, roundId: pick });
      if (!res.ok) return onFail(res);
      setPick("");
    });

  return (
    <li>
      <Card className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="break-words text-base font-semibold">{judge.title ? `${judge.title} ` : ""}{judge.name}</p>
            {(judge.phone || judge.email) && <p className="break-words text-sm text-muted">{[judge.phone, judge.email].filter(Boolean).join(" · ")}</p>}
          </div>
          <div className="-mr-2 -mt-2 flex shrink-0">
            <Button variant="ghost" size="icon" className="size-11" aria-label={`${t("form.editTitle")}: ${judge.name}`} onClick={onEdit}><Pencil aria-hidden /></Button>
            <Button variant="ghost" size="icon" className="size-11 text-danger" aria-label={`${t("delete.confirm")}: ${judge.name}`} onClick={onDelete}><Trash2 aria-hidden /></Button>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-muted">{t("progress.label")}</span>
            <span className="nums font-medium">{total ? t("progress.value", { submitted: judge.submitted, assigned: total }) : t("progress.none")}</span>
          </div>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={judge.submitted} aria-label={t("progress.label")} className="mt-2 h-2 overflow-hidden rounded-full bg-border">
            <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {total > 0 && (
          <ul className="mt-4 divide-y divide-border">
            {judge.assignments.map((a) => (
              <AssignmentRow key={`${a.id}-${a.slot}`} a={a} name={roundName(a.round)} onFail={onFail} when={a.round.scheduledAt ? when(a.round.scheduledAt) : null} />
            ))}
          </ul>
        )}

        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor={`pick-${judge.id}`} className="mb-1.5 block text-sm font-medium">{t("assign.title")}</label>
            <Select id={`pick-${judge.id}`} className="h-11 text-base" value={pick} disabled={pending || free.length === 0} onChange={(e) => setPick(e.target.value)}>
              <option value="">{free.length === 0 ? t("assign.none") : t("assign.choose")}</option>
              {free.map((r) => <option key={r.id} value={r.id}>{roundName(r)}</option>)}
            </Select>
          </div>
          <Button size="lg" variant="secondary" disabled={!pick} loading={pending} onClick={assign}>{t("assign.button")}</Button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="min-w-0 space-y-1">
            <Pill tone={CODE_TONE[judge.code.state]}>{t(`code.state.${judge.code.state}`)}</Pill>
            {judge.code.validUntil && judge.code.state !== "NONE" && <p className="nums text-xs text-muted">{t("code.until", { when: when(judge.code.validUntil) })}</p>}
            {judge.code.lastUsedAt && <p className="nums text-xs text-muted">{t("code.lastUsed", { when: when(judge.code.lastUsedAt) })}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {active && <Button variant="secondary" onClick={onRevoke}>{t("code.revoke")}</Button>}
            <Button onClick={onCode}><KeyRound aria-hidden /> {judge.code.state === "NONE" ? t("code.generate") : t("code.regenerate")}</Button>
          </div>
        </div>
      </Card>
    </li>
  );
}

function AssignmentRow({ a, name, when, onFail }: { a: JudgeView["assignments"][number]; name: string; when: string | null; onFail: (r: Extract<JudgeResult, { ok: false }>) => void }) {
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
    <li className="flex items-center gap-3 py-2.5">
      <div className="w-16 shrink-0">
        <Input
          aria-label={t("assign.changeSlot", { round: name })}
          className="h-11 text-center text-base"
          inputMode="numeric"
          pattern="[0-9]*"
          value={slot}
          disabled={pending || submitted}
          onChange={(e) => setSlot(e.target.value.replace(/\D/g, "").slice(0, 2))}
          onBlur={commitSlot}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        />
      </div>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium">{name}</p>
        <p className="nums text-xs text-muted">
          {a.round.room?.name ?? ""}{a.round.room && when ? " · " : ""}{when ?? ""}
          {(a.round.room || when) ? " · " : ""}{t(`source.${a.round.markSource}`)}
        </p>
      </div>
      <Pill tone={SHEET_TONE[a.sheet]}>{t(`sheet.${a.sheet}`)}</Pill>
      <Button variant="ghost" size="icon" className="size-11 shrink-0" disabled={pending || a.sheet !== "NONE"} aria-label={t("assign.remove", { round: name })} onClick={remove}><X aria-hidden /></Button>
    </li>
  );
}
