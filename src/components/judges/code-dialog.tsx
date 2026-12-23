"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Copy, Printer } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { generateAccessCode } from "@/lib/api/judges";
import { storeCard } from "./card-store";

type Issued = { code: string; linkUrl: string; validFrom: string; validUntil: string };

/** Choose the validity window, generate, then show the code once (large) with a QR and a print-card button. */
export function CodeDialog({
  judge, window: win, onClose,
}: { judge: { id: string; name: string } | null; window: { from: string; until: string }; onClose: () => void }) {
  const t = useTranslations("judges");
  const ui = useTranslations("ui");
  const fmt = useFormatter();
  const router = useRouter();
  const uid = React.useId();
  const [from, setFrom] = React.useState(win.from);
  const [until, setUntil] = React.useState(win.until);
  const [issued, setIssued] = React.useState<Issued | null>(null);
  const [qr, setQr] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();

  React.useEffect(() => {
    if (!issued) return;
    let live = true;
    QRCode.toDataURL(issued.linkUrl, { margin: 1, width: 320, errorCorrectionLevel: "M" }).then((url) => { if (live) setQr(url); }).catch(() => {});
    return () => { live = false; };
  }, [issued]);

  const generate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!judge) return;
    start(async () => {
      const res = await generateAccessCode({ judgeId: judge.id, validFrom: from, validUntil: until });
      if (!res.ok) { setError(t(`errors.${res.error}`)); return; }
      setError(null);
      setIssued({ code: res.code, linkUrl: res.linkUrl, validFrom: res.validFrom, validUntil: res.validUntil });
    });
  };

  const when = (iso: string) => fmt.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  const printCard = () => {
    if (!judge || !issued) return;
    storeCard(judge.id, issued);
    router.push(`/competition/judges/card?id=${judge.id}`);
  };

  const copy = async () => {
    if (!issued) return;
    try { await navigator.clipboard.writeText(issued.code); toast.success(t("code.copied")); } catch { /* clipboard unavailable */ }
  };

  const formId = `${uid}-form`;

  return (
    <Dialog
      open={!!judge}
      onOpenChange={(o) => { if (!o && !pending) onClose(); }}
      title={judge ? t("code.dialogTitle", { name: judge.name }) : ""}
      description={issued ? undefined : t("code.windowIntro")}
      size="md"
      footer={
        issued ? (
          <>
            <Button variant="secondary" onClick={onClose}>{t("code.done")}</Button>
            <Button onClick={printCard}><Printer aria-hidden /> {t("code.printCard")}</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={pending}>{ui("cancel")}</Button>
            <Button type="submit" form={formId} loading={pending}>{t("code.create")}</Button>
          </>
        )
      }
    >
      {issued ? (
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="text-sm text-muted">{t("code.showOnce")}</p>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">{t("code.codeLabel")}</p>
            <p className="nums mt-1 select-all font-mono text-4xl font-bold tracking-[0.12em] sm:text-5xl" aria-label={issued.code.split("").join(" ")}>{issued.code}</p>
            <Button variant="ghost" size="sm" className="mt-1 min-h-11" onClick={copy}><Copy aria-hidden /> {t("code.copy")}</Button>
          </div>
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URL, nothing to optimise
            <img src={qr} alt={t("code.qrAlt", { name: judge?.name ?? "" })} width={192} height={192} className="size-48 rounded-[8px] border border-border bg-white p-2" />
          ) : <div className="skeleton size-48" aria-hidden />}
          <p className="text-xs text-muted">{t("code.qrLabel")}</p>
          <p className="nums text-sm">{t("code.valid", { from: when(issued.validFrom), until: when(issued.validUntil) })}</p>
          <p className="text-xs text-muted">{t("code.doneHint")}</p>
        </div>
      ) : (
        <form id={formId} onSubmit={generate} className="space-y-4">
          <Field label={t("code.validFrom")} htmlFor={`${uid}-from`} required>
            <Input id={`${uid}-from`} type="datetime-local" className="h-11 text-base" value={from} onChange={(e) => setFrom(e.target.value)} required />
          </Field>
          <Field label={t("code.validUntil")} htmlFor={`${uid}-until`} required error={error ?? undefined}>
            <Input id={`${uid}-until`} type="datetime-local" className="h-11 text-base" value={until} onChange={(e) => setUntil(e.target.value)} required aria-invalid={!!error} aria-describedby={error ? `${uid}-until-error` : undefined} />
          </Field>
          <p className="text-xs text-muted">{t("code.replaceNote")}</p>
        </form>
      )}
    </Dialog>
  );
}
