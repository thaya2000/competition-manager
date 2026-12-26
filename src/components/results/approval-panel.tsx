"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Megaphone, Minus, PartyPopper, Plus, Trophy, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ReasonDialog } from "@/components/reason-dialog";
import { MedalBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { approveWinners, publishResults, setWinnerPlaces, revokeApproval, unpublishResults } from "@/lib/api/results";

type Result = { ok: boolean; error?: string; detail?: string };

export type PanelWinner = { participationId: string; place: number; name: string; school: string; indexNumber: string; average: number | null };

/** Gold-tinted proposed-winners panel with Approve / Publish / Revoke. Ties may exceed winnerPlaces. */
export function ApprovalPanel({
  roundId, status, approved, needsReview, winners, winnerPlaces, canApprove, printedCertificates,
}: {
  roundId: string;
  status: string;
  approved: boolean;
  needsReview: boolean;
  winners: PanelWinner[];
  winnerPlaces: number;
  canApprove: boolean;
  printedCertificates: number;
}) {
  const t = useTranslations("results");
  const router = useRouter();
  const [busy, startBusy] = React.useTransition();
  const [dlg, setDlg] = React.useState<null | "approve" | "revoke" | "printed" | "unpublish">(null);
  const [revokeReason, setRevokeReason] = React.useState("");

  const locked = status === "LOCKED" || status === "PUBLISHED";
  const published = status === "PUBLISHED";
  const excess = winners.length - winnerPlaces;
  const tied = winners.length > winnerPlaces;
  const byPlace = new Map<number, PanelWinner[]>();
  for (const w of winners) byPlace.set(w.place, [...(byPlace.get(w.place) ?? []), w]);

  const errText = (r: Result) => {
    const known = ["NOT_LOCKED", "NOT_FINAL", "NO_WINNERS", "NOT_APPROVED", "NEEDS_REVIEW", "NOT_PUBLISHED", "NOT_FOUND", "PRINTED", "PLACES_LOCKED"];
    return known.includes(r.error ?? "") ? t(`errors.${r.error}`) : t("errors.UNKNOWN");
  };
  const call = async (fn: () => Promise<Result>): Promise<Result | null> => {
    try {
      return await fn();
    } catch {
      toast.error(t("errors.UNKNOWN"));
      return null;
    }
  };
  const act = (fn: () => Promise<Result>, okMsg: string, then?: () => void) =>
    new Promise<void>((resolve, reject) => {
      startBusy(async () => {
        const r = await call(fn);
        if (r?.ok) { toast.success(okMsg); then?.(); router.refresh(); resolve(); }
        else { if (r) toast.error(errText(r)); reject(new Error("failed")); }
      });
    });

  const setPlaces = (n: number) => void act(() => setWinnerPlaces({ roundId, winnerPlaces: n }), t("panel.placesSaved")).catch(() => undefined);

  const celebrate = async () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const confetti = (await import("canvas-confetti")).default;
    const colors = ["#c8912e", "#e3b45c", "#b4470f", "#ffffff"];
    confetti({ particleCount: 90, spread: 70, origin: { y: 0.7 }, colors });
    window.setTimeout(() => confetti({ particleCount: 60, spread: 100, origin: { y: 0.6 }, colors }), 250);
  };

  const doRevoke = async (reason: string, acknowledgePrinted?: boolean) => {
    const r = await call(() => revokeApproval({ roundId, reason, acknowledgePrinted }));
    if (r?.ok) { toast.success(t("revoke.done")); router.refresh(); return; }
    if (r?.error === "PRINTED") { setRevokeReason(reason); setDlg("printed"); throw new Error("printed"); }
    if (r) toast.error(errText(r));
    throw new Error("failed");
  };

  return (
    <section aria-labelledby={`win-${roundId}`} className="rounded-[16px] border border-accent/40 bg-accent-soft p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-accent text-white"><Trophy className="size-5" aria-hidden /></span>
          <div>
            <h3 id={`win-${roundId}`} className="text-lg font-semibold">{approved ? t("panel.approvedTitle") : t("panel.proposedTitle")}</h3>
            {canApprove && !approved ? (
              <div className="mt-1 flex items-center gap-2 text-sm">
                <span className="text-muted">{t("panel.placesLabel")}</span>
                <Button size="icon" variant="secondary" className="size-11 rounded-full" disabled={busy || winnerPlaces <= 1} aria-label={t("panel.fewerPlaces")} onClick={() => setPlaces(winnerPlaces - 1)}><Minus /></Button>
                <span className="nums w-6 text-center text-lg font-semibold" aria-live="polite">{winnerPlaces}</span>
                <Button size="icon" variant="secondary" className="size-11 rounded-full" disabled={busy || winnerPlaces >= 10} aria-label={t("panel.morePlaces")} onClick={() => setPlaces(winnerPlaces + 1)}><Plus /></Button>
              </div>
            ) : (
              <p className="text-sm text-muted">{t("panel.places", { count: winnerPlaces })}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {approved && published && <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white">{t("panel.publishedTag")}</span>}
          {approved && !published && !needsReview && <span className="rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success">{t("panel.approvedTag")}</span>}
        </div>
      </div>

      {tied && (
        <p role="status" className="mt-4 flex items-start gap-2 rounded-[8px] bg-warning-soft px-3 py-2 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{t("panel.tieNotice", { winners: winners.length, places: winnerPlaces, extra: excess })}</span>
        </p>
      )}
      {needsReview && (
        <p role="status" className="mt-3 flex items-start gap-2 rounded-[8px] bg-warning-soft px-3 py-2 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{approved ? t("panel.needsReviewApproved") : t("panel.needsReview")}</span>
        </p>
      )}

      {winners.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{locked ? t("panel.noWinners") : t("panel.waiting")}</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {[...byPlace].map(([place, list]) => (
            <li key={place} className="flex items-start gap-3">
              <MedalBadge place={place} />
              <ul className="min-w-0 flex-1 space-y-1">
                {list.map((w) => (
                  <li key={w.participationId} className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0">
                      <span className="font-medium">{w.name}</span>
                      <span className="text-sm text-muted">, {w.school}, <span className="nums">{w.indexNumber}</span></span>
                    </span>
                    {w.average !== null && <span className="nums text-sm font-semibold">{w.average.toFixed(2)}</span>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}

      {canApprove ? (
        <div className="mt-5 flex flex-wrap gap-2">
          {(!approved || needsReview) && (
            <Button variant="gold" size="lg" disabled={!locked || winners.length === 0} onClick={() => setDlg("approve")}>
              <PartyPopper />{approved ? t("panel.reapprove") : t("panel.approve")}
            </Button>
          )}
          {approved && !published && !needsReview && (
            <Button size="lg" loading={busy} onClick={() => void act(() => publishResults({ roundId }), t("publish.done")).catch(() => undefined)}>
              <Megaphone />{t("panel.publish")}
            </Button>
          )}
          {published && <Button size="lg" variant="secondary" onClick={() => setDlg("unpublish")}>{t("panel.unpublish")}</Button>}
          {approved && <Button size="lg" variant="secondary" onClick={() => setDlg("revoke")}><Undo2 />{t("panel.revoke")}</Button>}
        </div>
      ) : (
        <p className="mt-4 text-xs text-muted">{t("panel.adminOnly")}</p>
      )}
      {!locked && <p className="mt-3 text-xs text-muted">{t("panel.needsLock")}</p>}

      <ConfirmDialog
        open={dlg === "approve"} onOpenChange={(o) => !o && setDlg(null)}
        title={t("approve.title")} description={tied ? t("approve.bodyTie", { winners: winners.length, places: winnerPlaces }) : t("approve.body", { count: winners.length })}
        confirmLabel={t("panel.approve")}
        onConfirm={() => act(() => approveWinners({ roundId }), t("approve.done"), () => void celebrate())}
      />
      <ConfirmDialog
        open={dlg === "unpublish"} onOpenChange={(o) => !o && setDlg(null)}
        title={t("unpublish.title")} description={t("unpublish.body")} confirmLabel={t("panel.unpublish")}
        onConfirm={() => act(() => unpublishResults({ roundId }), t("unpublish.done"))}
      />
      <ReasonDialog
        open={dlg === "revoke"} onOpenChange={(o) => !o && setDlg(null)} variant="danger"
        title={t("revoke.title")} description={t("revoke.body")} confirmLabel={t("panel.revoke")}
        onSubmit={(reason) => doRevoke(reason)}
      />
      <ConfirmDialog
        open={dlg === "printed"} onOpenChange={(o) => !o && setDlg(null)} variant="danger"
        title={t("revoke.printedTitle")} description={t("revoke.printedBody", { count: printedCertificates })}
        confirmLabel={t("revoke.anyway")}
        onConfirm={() => doRevoke(revokeReason, true)}
      />
    </section>
  );
}
