"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea, Label } from "@/components/ui/input";

/**
 * USAGE:
 *   <ReasonDialog open={o} onOpenChange={setO} title={t("unlock")} confirmLabel={t("unlock")}
 *     onSubmit={async (reason) => { await unlockAction({ id, reason }); }} />
 * The reason is required (trimmed, `minLength` default 3). Used for unlocks and other audited overrides.
 * onSubmit may be async; throw to keep the dialog open.
 */
export function ReasonDialog({
  open, onOpenChange, title, description, confirmLabel, variant = "primary", minLength = 3, onSubmit, pending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  variant?: "primary" | "danger";
  minLength?: number;
  onSubmit: (reason: string) => void | Promise<void>;
  pending?: boolean;
}) {
  const t = useTranslations("ui");
  const id = React.useId();
  const [reason, setReason] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const setOpen = (o: boolean) => { if (!o) { setReason(""); setTouched(false); } onOpenChange(o); };

  const trimmed = reason.trim();
  const error = !touched ? undefined : trimmed.length === 0 ? t("reason.required") : trimmed.length < minLength ? t("reason.tooShort", { min: minLength }) : undefined;
  const loading = busy || !!pending;

  const submit = async () => {
    setTouched(true);
    if (trimmed.length < minLength || loading) return;
    setBusy(true);
    try {
      await onSubmit(trimmed);
      setOpen(false);
    } catch {
      /* caller shows the error */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!loading) setOpen(o); }}
      title={title}
      description={description}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={loading}>{t("cancel")}</Button>
          <Button variant={variant === "danger" ? "danger" : "primary"} onClick={submit} loading={loading}>{confirmLabel ?? t("confirm")}</Button>
        </>
      }
    >
      <Label htmlFor={id}>{t("reason.label")}</Label>
      <Textarea
        id={id}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        onBlur={() => setTouched(true)}
        placeholder={t("reason.placeholder")}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : undefined}
        required
      />
      {error && <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-danger">{error}</p>}
    </Dialog>
  );
}
