"use client";

import * as React from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import QRCode from "qrcode";
import { ArrowLeft, Printer, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { localized } from "@/lib/i18n/localized";
import type { JudgeRoundRef } from "@/server/queries/judges";
import { clearCard, parseCard, rawCard } from "./card-store";

type CardJudge = { id: string; name: string; title: string | null; assignments: { slot: number; round: JudgeRoundRef }[] };

/** Printable A6-style judge card. The code comes only from the one-time hand-off in card-store. */
export function JudgeCardView({ judge, edition }: { judge: CardJudge; edition: string }) {
  const t = useTranslations("judges");
  const locale = useLocale();
  const fmt = useFormatter();
  const [cleared, setCleared] = React.useState(false);
  const [qr, setQr] = React.useState<string | null>(null);
  // undefined on the server / first paint, then the one-time payload from sessionStorage.
  const raw = React.useSyncExternalStore(
    () => () => {},
    () => rawCard(judge.id),
    () => undefined,
  );
  const ready = raw !== undefined;
  const card = React.useMemo(() => (cleared ? null : parseCard(raw ?? null)), [raw, cleared]);
  React.useEffect(() => {
    if (!card) return;
    let live = true;
    QRCode.toDataURL(card.linkUrl, { margin: 1, width: 480, errorCorrectionLevel: "M" }).then((u) => { if (live) setQr(u); }).catch(() => {});
    return () => { live = false; };
  }, [card]);

  const when = (iso: string) => fmt.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const display = `${judge.title ? judge.title + " " : ""}${judge.name}`;

  if (!ready) return <div className="skeleton h-96 max-w-md" aria-busy="true" />;
  if (!card) {
    return (
      <EmptyState
        icon={<ShieldOff />}
        title={t("card.goneTitle")}
        description={t("card.goneDesc")}
        actions={<Button asChild variant="secondary"><Link href="/competition/judges"><ArrowLeft aria-hidden /> {t("card.back")}</Link></Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      <style>{`@media print{body *{visibility:hidden}.judge-card,.judge-card *{visibility:visible}.judge-card{position:fixed;inset:0;margin:0;box-shadow:none;border:0}@page{margin:12mm}}`}</style>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Button asChild variant="ghost"><Link href="/competition/judges"><ArrowLeft aria-hidden /> {t("card.back")}</Link></Button>
        <div className="flex-1" />
        <Button variant="secondary" onClick={() => { clearCard(judge.id); setCleared(true); }}>{t("card.clear")}</Button>
        <Button onClick={() => window.print()}><Printer aria-hidden /> {t("card.print")}</Button>
      </div>

      <article className="judge-card mx-auto w-full max-w-md rounded-[16px] border border-border bg-white p-6 text-black shadow-md" aria-label={t("card.title")}>
        <p className="text-xs font-semibold uppercase tracking-widest text-neutral-500">{edition}</p>
        <h2 className="mt-1 text-lg font-semibold">{t("card.welcome")}</h2>
        <p className="mt-4 text-xs uppercase tracking-wide text-neutral-500">{t("card.name")}</p>
        <p className="break-words text-2xl font-semibold">{display}</p>

        <div className="mt-5 flex items-center gap-5">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URL
            <img src={qr} alt="" width={144} height={144} className="size-36 shrink-0" />
          ) : <div className="skeleton size-36 shrink-0" aria-hidden />}
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-neutral-500">{t("card.code")}</p>
            <p className="nums font-mono text-3xl font-bold tracking-[0.1em]">{card.code}</p>
            <p className="mt-2 text-xs text-neutral-600">{t("card.scan")}</p>
          </div>
        </div>
        <p className="nums mt-3 text-xs text-neutral-600">{t("card.validity", { from: when(card.validFrom), until: when(card.validUntil) })}</p>

        <h3 className="mt-6 border-t border-neutral-200 pt-4 text-sm font-semibold">{t("card.rounds")}</h3>
        {judge.assignments.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600">{t("card.noRounds")}</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {judge.assignments.map((a) => (
              <li key={a.round.id} className="text-sm">
                <p className="break-words font-medium">
                  {localized(locale, a.round.competition.name, a.round.competition.nameTa)} · {a.round.label}
                </p>
                <p className="nums text-xs text-neutral-600">
                  {t("card.slot", { slot: a.slot })} · {a.round.room ? t("card.room", { room: a.round.room.name }) : t("card.noRooms")}
                  {a.round.scheduledAt ? ` · ${when(a.round.scheduledAt)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-5 text-xs text-neutral-500">{t("card.keep", { name: display })}</p>
      </article>
    </div>
  );
}
