"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { GitMerge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { mergePeople } from "@/lib/api/registration";

export function MergeConfirm({ keepId, removeId, keepName, removeName }: { keepId: string; removeId: string; keepName: string; removeName: string }) {
  const t = useTranslations("entries");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await mergePeople({ keepId, removeId });
      if (!r.ok) return setError(r.error);
      toast.success(t("toast.merged", { count: r.moved }));
      router.push(`/registration/people/view?id=${keepId}`);
    });

  return (
    <>
      <Button size="lg" className="min-h-11" onClick={() => setOpen(true)}><GitMerge aria-hidden />{t("merge.confirm")}</Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={t("merge.confirmTitle", { remove: removeName, keep: keepName })}
        description={t("merge.confirmDesc")}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t("merge.cancel")}</Button>
          <Button variant="danger" loading={pending} onClick={submit}>{t("merge.confirm")}</Button>
        </>}
      >
        {error && <p role="alert" className="text-sm text-danger">{t(`errors.${error}`)}</p>}
      </Dialog>
    </>
  );
}
