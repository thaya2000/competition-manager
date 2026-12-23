"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { createJudge, updateJudge } from "@/lib/api/judges";

export type JudgeFormValue = { id?: string; name: string; title: string; phone: string; email: string };

export function JudgeFormDialog({ open, onOpenChange, value }: { open: boolean; onOpenChange: (o: boolean) => void; value: JudgeFormValue | null }) {
  const t = useTranslations("judges");
  const ui = useTranslations("ui");
  const uid = React.useId();
  const [v, setV] = React.useState<JudgeFormValue>(value ?? { name: "", title: "", phone: "", email: "" });
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.name.trim()) { setError(t("errors.invalid")); return; }
    start(async () => {
      const res = v.id ? await updateJudge({ ...v, id: v.id }) : await createJudge(v);
      if (!res.ok) { setError(t(`errors.${res.error}`)); return; }
      toast.success(t("saved"));
      onOpenChange(false);
    });
  };

  const set = (k: keyof JudgeFormValue) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const formId = `${uid}-form`;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!pending) onOpenChange(o); }}
      title={value?.id ? t("form.editTitle") : t("form.addTitle")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={pending}>{ui("cancel")}</Button>
          <Button type="submit" form={formId} loading={pending}>{t("form.save")}</Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        <Field label={t("form.name")} htmlFor={`${uid}-name`} required error={error ?? undefined}>
          <Input id={`${uid}-name`} className="h-11 text-base" value={v.name} onChange={set("name")} maxLength={120} required autoFocus aria-invalid={!!error} aria-describedby={error ? `${uid}-name-error` : undefined} />
        </Field>
        <Field label={t("form.title")} htmlFor={`${uid}-title`} hint={t("form.titleHint")}>
          <Input id={`${uid}-title`} className="h-11 text-base" value={v.title} onChange={set("title")} maxLength={60} />
        </Field>
        <Field label={t("form.phone")} htmlFor={`${uid}-phone`}>
          <Input id={`${uid}-phone`} className="h-11 text-base" type="tel" inputMode="tel" value={v.phone} onChange={set("phone")} maxLength={40} />
        </Field>
        <Field label={t("form.email")} htmlFor={`${uid}-email`}>
          <Input id={`${uid}-email`} className="h-11 text-base" type="email" inputMode="email" value={v.email} onChange={set("email")} maxLength={120} />
        </Field>
      </form>
    </Dialog>
  );
}
