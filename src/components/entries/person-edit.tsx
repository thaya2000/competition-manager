"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { updatePerson } from "@/lib/api/registration";

export type PersonFormValues = {
  id: string; firstName: string; lastName: string; firstNameTa: string | null; lastNameTa: string | null; dateOfBirth: string;
  phone: string | null; email: string | null; address: string | null; guardianName: string | null; guardianPhone: string | null; notes: string | null;
};

export function PersonEdit({ person }: { person: PersonFormValues }) {
  const t = useTranslations("entries");
  const c = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(person);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof PersonFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const ok = v.firstName.trim() && v.lastName.trim() && /^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth);

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await updatePerson({
        id: v.id, firstName: v.firstName, lastName: v.lastName, firstNameTa: v.firstNameTa ?? "", lastNameTa: v.lastNameTa ?? "",
        dateOfBirth: v.dateOfBirth, phone: v.phone ?? "", email: v.email ?? "", address: v.address ?? "",
        guardianName: v.guardianName ?? "", guardianPhone: v.guardianPhone ?? "", notes: v.notes ?? "",
      });
      if (!r.ok) return setError(r.error);
      toast.success(t("toast.personSaved"));
      setOpen(false);
      router.refresh();
    });

  const f = (key: keyof PersonFormValues, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label} htmlFor={`p-${key}`} required={extra.required}>
      <Input id={`p-${key}`} className="h-11 text-base" value={(v[key] as string | null) ?? ""} onChange={set(key)} {...extra} />
    </Field>
  );

  return (
    <>
      <Button variant="secondary" className="min-h-11" onClick={() => { setV(person); setOpen(true); }}><Pencil aria-hidden />{t("profile.edit")}</Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="lg"
        title={t("personForm.title")}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)}>{c("cancel")}</Button>
          <Button loading={pending} disabled={!ok} onClick={submit}>{c("save")}</Button>
        </>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {f("firstName", t("personForm.firstName"), { required: true })}
          {f("lastName", t("personForm.lastName"), { required: true })}
          {f("firstNameTa", t("personForm.firstNameTa"), { lang: "ta" })}
          {f("lastNameTa", t("personForm.lastNameTa"), { lang: "ta" })}
          {f("dateOfBirth", t("personForm.dob"), { type: "date", required: true })}
          {f("phone", t("personForm.phone"), { type: "tel", inputMode: "tel" })}
          {f("email", t("personForm.email"), { type: "email" })}
          {f("guardianName", t("personForm.guardianName"))}
          {f("guardianPhone", t("personForm.guardianPhone"), { type: "tel", inputMode: "tel" })}
          <div className="sm:col-span-2">{f("address", t("personForm.address"))}</div>
          <div className="sm:col-span-2">
            <Field label={t("personForm.notes")} htmlFor="p-notes">
              <Textarea id="p-notes" className="text-base" value={v.notes ?? ""} onChange={set("notes")} />
            </Field>
          </div>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{t(`errors.${error}`)}</p>}
      </Dialog>
    </>
  );
}
