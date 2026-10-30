"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

/**
 * USAGE:
 *   <ConfirmDialog open={o} onOpenChange={setO} title={t("deleteTitle")} description={t("deleteDesc")}
 *     confirmLabel={t("delete")} variant="danger" typedPhrase={name} onConfirm={async () => { await action(); }} />
 * `typedPhrase` (optional) forces the user to type it before Confirm enables (dangerous actions).
 * onConfirm may be async; the button shows a spinner and the dialog closes on success (throw to keep it open).
 * `pending` can be passed when the caller runs the action itself (e.g. useTransition).
 */
export function ConfirmDialog({
  open, onOpenChange, title, description, confirmLabel, cancelLabel, variant = "primary", typedPhrase, onConfirm, pending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "danger";
  typedPhrase?: string;
  onConfirm: () => void | Promise<void>;
  pending?: boolean;
}) {
  const t = useTranslations("ui");
  const [typed, setTyped] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const id = React.useId();

  const setOpen = (o: boolean) => { if (!o) setTyped(""); onOpenChange(o); };

  const matches = !typedPhrase || typed.trim() === typedPhrase.trim();
  const loading = busy || !!pending;

  const run = async () => {
    if (!matches || loading) return;
    setBusy(true);
    try {
      await onConfirm();
      setOpen(false);
    } catch {
      /* caller surfaces the error (toast); keep dialog open */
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
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={loading}>{cancelLabel ?? t("cancel")}</Button>
          <Button variant={variant === "danger" ? "danger" : "primary"} onClick={run} disabled={!matches} loading={loading}>
            {confirmLabel ?? t("confirm")}
          </Button>
        </>
      }
    >
      {typedPhrase && (
        <form onSubmit={(e) => { e.preventDefault(); void run(); }}>
          <Label htmlFor={id}>{t("confirm.typePrompt", { phrase: typedPhrase })}</Label>
          <Input
            id={id}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label={t("confirm.typeLabel")}
            aria-invalid={typed.length > 0 && !matches}
            aria-describedby={typed.length > 0 && !matches ? `${id}-err` : undefined}
          />
          {typed.length > 0 && !matches && (
            <p id={`${id}-err`} className="mt-1 text-xs text-danger">{t("confirm.mismatch")}</p>
          )}
        </form>
      )}
    </Dialog>
  );
}
