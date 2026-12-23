"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, CalendarRange, MapPin, Pencil, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Pill, type Tone } from "@/components/status-badge";
import { setEditionStatus } from "@/lib/api/setup";
import type { EditionRow } from "@/lib/api/setup-types";
import { BasicsForm } from "./basics-form";
import { EDITION_FLOW, allowedTransitions } from "@/domain";
import { useRun } from "./use-run";

const TONE: Record<string, Tone> = { DRAFT: "neutral", REGISTRATION: "info", PLANNING: "info", COMPETING: "primary", RESULTS: "success", ARCHIVED: "neutral" };

export type EditionView = Omit<EditionRow, "startDate" | "endDate" | "createdAt" | "updatedAt"> & { startDate: string | null; endDate: string | null };

export function EditionStatusPill({ status }: { status: string }) {
  const t = useTranslations("setup.status");
  return <Pill tone={TONE[status] ?? "neutral"}>{t(status)}</Pill>;
}

/** The current edition: facts, lifecycle stepper with forward/back moves, and edit dialog. */
export function CurrentEditionCard({ edition, locale }: { edition: EditionView; locale: string }) {
  const t = useTranslations("setup.edition");
  const st = useTranslations("setup.status");
  const format = useFormatter();
  const router = useRouter();
  const { run, pending } = useRun();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const idx = EDITION_FLOW.indexOf(edition.status as (typeof EDITION_FLOW)[number]);
  const [prev, next] = [allowedTransitions(edition.status).find((s) => EDITION_FLOW.indexOf(s) < idx), allowedTransitions(edition.status).find((s) => EDITION_FLOW.indexOf(s) > idx)];
  const name = locale === "ta" && edition.nameTa ? edition.nameTa : edition.name;
  const fmt = (d: string | null) => (d ? format.dateTime(new Date(`${d}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) : null);
  const dates = [fmt(edition.startDate), fmt(edition.endDate)].filter(Boolean).join(" – ");

  const move = (to: string) =>
    run(
      () => setEditionStatus(edition.id, to),
      () => {
        toast.success(t("statusChanged", { status: st(to) }));
        setConfirm(null);
        router.refresh();
      },
    );

  return (
    <Card>
      <CardContent className="space-y-6 sm:p-8">
        <div className="flex items-start gap-4">
          {edition.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={edition.logoUrl} alt="" className="size-16 shrink-0 rounded-[12px] border border-border bg-card object-contain" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="nums display text-3xl font-bold">{edition.year}</p>
              <EditionStatusPill status={edition.status} />
            </div>
            <h2 className="mt-1 text-lg font-semibold">{name}</h2>
            <dl className="mt-2 space-y-1 text-sm text-muted">
              {dates && <div className="flex items-center gap-2"><CalendarRange className="size-4 shrink-0" aria-hidden /><dt className="sr-only">{t("dates")}</dt><dd className="nums">{dates}</dd></div>}
              {edition.venue && <div className="flex items-center gap-2"><MapPin className="size-4 shrink-0" aria-hidden /><dt className="sr-only">{t("venue")}</dt><dd>{edition.venue}</dd></div>}
            </dl>
          </div>
          <Button variant="secondary" onClick={() => setEditing(true)}><Pencil /> {t("edit")}</Button>
        </div>

        <ol className="flex flex-wrap gap-2" aria-label={t("lifecycle")}>
          {EDITION_FLOW.map((s, i) => (
            <li
              key={s}
              aria-current={i === idx ? "step" : undefined}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium ${
                i < idx ? "bg-primary-soft text-primary" : i === idx ? "bg-primary text-primary-fg" : "bg-border/50 text-muted"
              }`}
            >
              {i < idx && <Check className="size-3" aria-hidden />}
              {st(s)}
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap gap-2">
          {prev && (
            <Button variant="secondary" size="lg" loading={pending && confirm === prev} onClick={() => { setConfirm(prev); move(prev); }}>
              <ArrowLeft /> {t("moveBack", { status: st(prev) })}
            </Button>
          )}
          {next && (
            <Button size="lg" onClick={() => setConfirm(next)}>
              {t("moveTo", { status: st(next) })} <ArrowRight />
            </Button>
          )}
        </div>
        <p className="text-sm text-muted">{t(`hint.${edition.status}`)}</p>
      </CardContent>

      <Dialog
        open={confirm !== null && confirm === next}
        onOpenChange={(o) => !o && setConfirm(null)}
        size="sm"
        title={next ? t("confirmTitle", { status: st(next) }) : ""}
        description={next ? t(`confirmDesc.${next}`) : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>{t("cancel")}</Button>
            <Button loading={pending} onClick={() => next && move(next)}>{t("confirm")}</Button>
          </>
        }
      />

      <Dialog open={editing} onOpenChange={setEditing} size="lg" title={t("editTitle")}>
        <div className="pb-3">
          <BasicsForm
            editionId={edition.id}
            defaults={{ year: edition.year, name: edition.name, nameTa: edition.nameTa, startDate: edition.startDate ?? "", endDate: edition.endDate ?? "", venue: edition.venue, logoUrl: edition.logoUrl, avatarUrl: edition.avatarUrl, memorialText: edition.memorialText, memorialTextTa: edition.memorialTextTa }}
            submitLabel={t("save")}
            onSaved={() => {
              setEditing(false);
              toast.success(t("saved"));
              router.refresh();
            }}
          />
        </div>
      </Dialog>
    </Card>
  );
}

export function EditionsList({ editions, currentId, locale }: { editions: EditionView[]; currentId: string | null; locale: string }) {
  const t = useTranslations("setup.edition");
  return (
    <ul className="ui-card divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-card">
      {editions.map((e) => (
        <li key={e.id}>
          <Link href={`/setup/edition?edition=${e.id}`} className="press flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 [@media(hover:hover)]:hover:bg-primary-soft" aria-current={e.id === currentId ? "true" : undefined}>
            <span className="nums w-14 text-lg font-bold">{e.year}</span>
            <span className="min-w-0 flex-1 font-medium">{locale === "ta" && e.nameTa ? e.nameTa : e.name}</span>
            <span className="nums text-sm text-muted">{t("counts", { categories: e._count.ageCategories, entries: e._count.entries })}</span>
            <EditionStatusPill status={e.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
