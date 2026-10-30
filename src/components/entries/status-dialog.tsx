"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { setEntriesStatus } from "@/server/actions/entries";

/** Confirm withdraw / restore for one or many entries. */
export function StatusDialog({ open, onOpenChange, entryIds, status, onDone }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  entryIds: string[];
  status: "WITHDRAWN" | "REGISTERED";
  onDone: () => void;
}) {
  const t = useTranslations("entries");
  const c = useTranslations("common");
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const key = status === "WITHDRAWN" ? "withdraw" : "restore";

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await setEntriesStatus({ entryIds, status, reason: reason || undefined });
      if (!r.ok) return setError(r.error);
      toast.success(t(status === "WITHDRAWN" ? "toast.withdrawn" : "toast.restored", { count: r.count }));
      setReason("");
      onOpenChange(false);
      onDone();
    });

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={t(`${key}.title`, { count: entryIds.length })}
      description={t(`${key}.desc`)}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{c("cancel")}</Button>
          <Button variant={status === "WITHDRAWN" ? "danger" : "primary"} loading={pending} onClick={submit}>{t(`${key}.confirm`)}</Button>
        </>
      }
    >
      {status === "WITHDRAWN" && (
        <div>
          <label htmlFor="withdraw-reason" className="mb-1.5 block text-sm font-medium">{t("withdraw.reason")}</label>
          <Textarea id="withdraw-reason" className="text-base" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{t(`errors.${error}`)}</p>}
    </Dialog>
  );
}
