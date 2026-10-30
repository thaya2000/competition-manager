"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Native <dialog>: focus trap, Escape and inert background for free. Bottom sheet on phones. */
export function SubmitDialog({
  open,
  count,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  count: number;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("judge.submit");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      aria-labelledby="submit-title"
      aria-describedby="submit-body"
      className="m-0 mt-auto w-full max-w-none rounded-t-3xl border-0 bg-card p-0 text-foreground shadow-lg backdrop:bg-black/40 sm:m-auto sm:max-w-md sm:rounded-3xl"
    >
      <div className="px-5 pb-safe pt-6">
        <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-warning-soft text-warning">
          <Lock className="size-6" aria-hidden />
        </div>
        <h2 id="submit-title" className="text-2xl font-semibold">
          {t("title")}
        </h2>
        <p id="submit-body" className="mt-2 text-base">
          {t("body")}
        </p>
        <p className="nums mt-1 text-sm text-muted">{t("summary", { count })}</p>
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-col-reverse gap-2 pb-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" size="lg" className="h-12" onClick={onCancel} disabled={busy} autoFocus>
            {t("cancel")}
          </Button>
          <Button size="lg" className="h-12" onClick={onConfirm} loading={busy}>
            {busy ? t("submitting") : t("confirm")}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
