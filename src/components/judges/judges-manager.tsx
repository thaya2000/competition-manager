"use client";

import * as React from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowRight, ChevronRight, Gavel, KeyRound, Pencil, Plus, ShieldOff, Trash2, X } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { PagingBar } from "@/components/ui/paging-bar";
import { RoundTags, TimeAndRoom } from "./round-bits";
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
  const [at, setAt] = React.useState(0);
  const [size, setSize] = React.useState(10);
  const pages = Math.max(1, Math.ceil(judges.length / size));
  const page = Math.min(at, pages - 1);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const opened = judges.find((j) => j.id === openId);
  const edit = (j: JudgeView) => openForm({ id: j.id, name: j.name, title: j.title ?? "", phone: j.phone ?? "", email: j.email ?? "" });
  const [removing, setRemoving] = React.useState<JudgeView | null>(null);
  const [revoking, setRevoking] = React.useState<JudgeView | null>(null);

  const fail = (res: Extract<JudgeResult, { ok: false }>) => toast.error(t(`errors.${res.error}`));

  return (
    <div className="space-y-4 pb-6">
      <AutoRefresh />
      <Tabs value={tab} onValueChange={setTab} items={[{ value: "judges", label: t("tabs.judges"), count: judges.length }, { value: "rounds", label: t("tabs.rounds"), count: rounds.length }]}
        actions={tab === "judges" && canManage ? <Button className="min-h-11" onClick={() => openForm(null)}><Plus aria-hidden /> {t("add")}</Button> : undefined}>
        <TabsContent value="judges" className="pt-2">
          {judges.length === 0 ? (
            <EmptyState icon={<Gavel />} title={t("emptyTitle")} description={t("emptyDesc")} actions={canManage ? <Button onClick={() => openForm(null)}><Plus aria-hidden /> {t("add")}</Button> : undefined} />
          ) : (
            <>
            <Card className="overflow-hidden p-0">
              <table className="w-full table-fixed text-left text-sm">
                <thead className="bg-primary-soft text-[11px] font-bold uppercase tracking-wide text-primary">
                  <tr className="[&>th]:px-4 [&>th]:py-3">
                    <th scope="col">{t("table.judge")}</th>
                    <th scope="col" className="hidden w-36 lg:table-cell">{t("table.contact")}</th>
                    <th scope="col" className="hidden w-56 min-[1440px]:table-cell">{t("table.nextRound")}</th>
                    <th scope="col" className="w-20 text-center sm:w-24">{t("tabs.rounds")}</th>
                    <th scope="col" className="hidden w-44 md:table-cell">{t("progress.label")}</th>
                    <th scope="col" className="hidden w-40 md:table-cell">{t("table.code")}</th>
                    <th scope="col" className="hidden w-28 sm:table-cell"><span className="sr-only">{t("table.actions")}</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {judges.slice(page * size, (page + 1) * size).map((j) => (
                    <JudgeRow
                      key={j.id}
                      judge={j}
                      onOpen={() => setOpenId(j.id)}
                      onEdit={() => edit(j)}
                      onDelete={() => setRemoving(j)}
                      onCode={() => setCodeFor({ id: j.id, name: j.name })}
                      onRevoke={() => setRevoking(j)}
                    />
                  ))}
                </tbody>
              </table>
            </Card>
            <PagingBar className="mt-3" page={page + 1} pageCount={pages} total={judges.length} size={size} onPage={(p) => setAt(p - 1)} onSize={(n) => { setSize(n); setAt(0); }} />
            </>
          )}
        </TabsContent>
        <TabsContent value="rounds" className="pt-2">
          <RoundsSetup rounds={rounds} />
        </TabsContent>
      </Tabs>

      <Link href="/competition/print" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted [@media(hover:hover)]:hover:text-foreground">
        {t("next")} <ArrowRight className="size-4" aria-hidden />
      </Link>

      {opened && (
        <JudgeRounds key={opened.id} judge={opened} rounds={rounds} onClose={() => setOpenId(null)} onFail={fail}
          onCode={() => setCodeFor({ id: opened.id, name: opened.name })} onRevoke={() => setRevoking(opened)}
          onEdit={() => edit(opened)} onDelete={() => { setOpenId(null); setRemoving(opened); }} />
      )}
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

const initials = (name: string) => name.split(/[\s.]+/).filter(Boolean).slice(-2).map((w) => [...w][0]).join("").toUpperCase();

function Avatar({ name }: { name: string }) {
  return <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-xs font-bold text-white shadow-sm">{initials(name)}</span>;
}

/** The access code's state with its buttons; used in the table and in the judge's window. */
function CodeControls({ judge, onCode, onRevoke }: { judge: JudgeView; onCode: () => void; onRevoke: () => void }) {
  const t = useTranslations("judges");
  const fmt = useFormatter();
  const when = (iso: string) => fmt.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const active = judge.code.state === "ACTIVE" || judge.code.state === "UPCOMING";
  const make = judge.code.state === "NONE" ? t("code.generate") : t("code.regenerate");
  return (
    <div className="flex items-center gap-1">
      <span className="min-w-0 truncate" title={[judge.code.validUntil && judge.code.state !== "NONE" ? t("code.until", { when: when(judge.code.validUntil) }) : "", judge.code.lastUsedAt ? t("code.lastUsed", { when: when(judge.code.lastUsedAt) }) : ""].filter(Boolean).join(". ") || undefined}>
        <Pill tone={CODE_TONE[judge.code.state]}>{t(`code.state.${judge.code.state}`)}</Pill>
      </span>
      {active && <Button variant="ghost" size="icon" className="size-11 text-muted" aria-label={`${t("code.revoke")}: ${judge.name}`} title={t("code.revoke")} onClick={onRevoke}><ShieldOff aria-hidden /></Button>}
      <Button variant="ghost" size="icon" className="size-11 text-primary" aria-label={`${make}: ${judge.name}`} title={make} onClick={onCode}><KeyRound aria-hidden /></Button>
    </div>
  );
}

function Progress({ judge }: { judge: JudgeView }) {
  const t = useTranslations("judges");
  const total = judge.assignments.length;
  if (!total) return <span className="text-xs text-muted">{t("progress.none")}</span>;
  return (
    <div className="flex items-center gap-2">
      <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={judge.submitted} aria-label={t("progress.label")} className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
        <div className="h-full rounded-full bg-success" style={{ width: `${Math.round((judge.submitted / total) * 100)}%` }} />
      </div>
      <span className="nums text-xs font-semibold text-muted">{t("progress.value", { submitted: judge.submitted, assigned: total })}</span>
    </div>
  );
}

function JudgeRow({ judge, onOpen, onEdit, onDelete, onCode, onRevoke }: { judge: JudgeView; onOpen: () => void; onEdit: () => void; onDelete: () => void; onCode: () => void; onRevoke: () => void }) {
  const t = useTranslations("judges");
  const locale = useLocale();
  const fmt = useFormatter();
  // the soonest round still waiting for this judge's sheet
  const next = judge.assignments.filter((a) => a.sheet !== "SUBMITTED" && a.round.scheduledAt).sort((a, b) => a.round.scheduledAt!.localeCompare(b.round.scheduledAt!))[0];
  return (
    <tr className="transition-colors [&>td]:px-4 [&>td]:py-2.5 [@media(hover:hover)]:hover:bg-primary-soft/50">
      <td>
        <button type="button" onClick={onOpen} className="press flex min-h-11 w-full items-center gap-2.5 text-left">
          <Avatar name={judge.name} />
          <span className="min-w-0">
            <span className="block break-words font-bold leading-5">{judge.name}</span>
            {judge.title && <span className="block break-words text-xs text-muted">{judge.title}</span>}
          </span>
        </button>
      </td>
      <td className="nums hidden truncate text-muted lg:table-cell" title={judge.email ?? undefined}>{judge.phone ?? judge.email}</td>
      <td className="hidden min-[1440px]:table-cell">
        {next && (
          <span className="flex min-w-0 flex-col text-xs">
            <span className="break-words font-semibold">{localized(locale, next.round.competition.name, next.round.competition.nameTa)}, {localized(locale, next.round.category.name, next.round.category.nameTa)}</span>
            <span className="nums truncate text-muted">{fmt.dateTime(new Date(next.round.scheduledAt!), { weekday: "short", hour: "numeric", minute: "2-digit" })}{next.round.room ? `, ${next.round.room.name}` : ""}</span>
          </span>
        )}
      </td>
      <td className="text-center">
        <button type="button" onClick={onOpen} aria-label={`${t("tabs.rounds")}: ${judge.name}`}
          className="press nums inline-flex min-h-11 min-w-14 items-center justify-center gap-0.5 rounded-full bg-primary-soft px-3 text-sm font-bold text-primary">
          {judge.assignments.length}<ChevronRight className="size-4" aria-hidden />
        </button>
      </td>
      <td className="hidden md:table-cell"><Progress judge={judge} /></td>
      <td className="hidden md:table-cell"><CodeControls judge={judge} onCode={onCode} onRevoke={onRevoke} /></td>
      <td className="hidden sm:table-cell">
        <div className="flex justify-end">
          <Button variant="ghost" size="icon" className="size-11" aria-label={`${t("form.editTitle")}: ${judge.name}`} onClick={onEdit}><Pencil aria-hidden /></Button>
          <Button variant="ghost" size="icon" className="size-11 text-danger" aria-label={`${t("delete.confirm")}: ${judge.name}`} onClick={onDelete}><Trash2 aria-hidden /></Button>
        </div>
      </td>
    </tr>
  );
}

/** One judge's rounds: the list, adding one, and the access code. */
function JudgeRounds({ judge, rounds, onClose, onFail, onCode, onRevoke, onEdit, onDelete }: {
  judge: JudgeView; rounds: RoundJudgeSetup[]; onClose: () => void; onCode: () => void; onRevoke: () => void; onEdit: () => void; onDelete: () => void;
  onFail: (r: Extract<JudgeResult, { ok: false }>) => void;
}) {
  const t = useTranslations("judges");
  const locale = useLocale();
  const fmt = useFormatter();
  const [pending, start] = React.useTransition();
  const [pick, setPick] = React.useState("");
  const free = rounds.filter((r) => !judge.assignments.some((a) => a.round.id === r.id) && r.status !== "LOCKED" && r.status !== "PUBLISHED");
  const short = (iso: string) => fmt.dateTime(new Date(iso), { weekday: "short", hour: "numeric", minute: "2-digit" });
  const roundName = (r: RoundJudgeSetup | JudgeView["assignments"][number]["round"]) =>
    `${localized(locale, r.competition.name, r.competition.nameTa)}, ${localized(locale, r.category.name, r.category.nameTa)}, ${r.label}`;

  const assign = () =>
    start(async () => {
      const res = await assignJudge({ judgeId: judge.id, roundId: pick });
      if (!res.ok) return onFail(res);
      setPick("");
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={<span className="flex items-center gap-2.5"><Avatar name={judge.name} />{judge.name}</span>}>
      <div className="space-y-3 pb-1">
        <Progress judge={judge} />
        {judge.assignments.length > 0 && (
          <ul className="divide-y divide-border/60 rounded-[16px] border border-border bg-card px-3">
            {judge.assignments.map((a) => (
              <AssignmentRow key={`${a.id}-${a.slot}`} a={a} name={roundName(a.round)}
                title={localized(locale, a.round.competition.name, a.round.competition.nameTa)}
                category={localized(locale, a.round.category.name, a.round.category.nameTa)}
                time={a.round.scheduledAt ? short(a.round.scheduledAt) : null} onFail={onFail} />
            ))}
          </ul>
        )}
        <div className="flex items-center gap-2">
          <Select aria-label={t("assign.title")} className="h-11 min-w-0 flex-1 text-base" value={pick} disabled={pending || free.length === 0} onChange={(e) => setPick(e.target.value)}>
            <option value="">{free.length === 0 ? t("assign.none") : `+ ${t("assign.title")}`}</option>
            {free.map((r) => <option key={r.id} value={r.id}>{roundName(r)}</option>)}
          </Select>
          {pick && <Button className="min-h-11" loading={pending} onClick={assign}>{t("assign.button")}</Button>}
        </div>
        <div className="rounded-[16px] border border-border bg-card py-1 pl-3 pr-1.5"><CodeControls judge={judge} onCode={onCode} onRevoke={onRevoke} /></div>
        {/* on a phone the table has no room for these */}
        <div className="flex gap-2 sm:hidden">
          <Button variant="secondary" className="min-h-11 flex-1" onClick={onEdit}><Pencil aria-hidden />{t("form.editTitle")}</Button>
          <Button variant="secondary" className="min-h-11 text-danger" onClick={onDelete}><Trash2 aria-hidden />{t("delete.confirm")}</Button>
        </div>
      </div>
    </Dialog>
  );
}

function AssignmentRow({ a, name, title, category, time, onFail }: {
  a: JudgeView["assignments"][number]; name: string; title: string; category: string; time: string | null; onFail: (r: Extract<JudgeResult, { ok: false }>) => void;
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
    <li className="flex items-center gap-2 py-1.5">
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
      <div className="min-w-0 flex-1" title={`${name}, ${t(`source.${a.round.markSource}`)}`}>
        <p className="truncate text-sm font-semibold">{title}</p>
        <RoundTags category={category} round={a.round.label} />
      </div>
      <div className="hidden w-32 shrink-0 sm:block"><TimeAndRoom time={time} room={a.round.room?.name} /></div>
      {a.sheet !== "NONE" && <Pill tone={SHEET_TONE[a.sheet]}>{t(`sheet.${a.sheet}`)}</Pill>}
      <Button variant="ghost" size="icon" className="-mr-2 size-11 shrink-0 text-muted" disabled={pending || a.sheet !== "NONE"} aria-label={t("assign.remove", { round: name })} onClick={remove}><X aria-hidden /></Button>
    </li>
  );
}
