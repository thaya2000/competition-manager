"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertTriangle, ArrowRight, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Card } from "@/components/ui/card";
import { MergeConfirm } from "@/components/entries/merge-confirm";
import { MergePicker } from "@/components/entries/merge-picker";
import { StaffPage, useApi } from "@/components/setup/staff-page";
import { can, type Role } from "@/lib/auth/permissions";
import type { MergePreview, PersonBrief } from "@/lib/api/registration-types";

const name = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

function Merge({ role }: { role: Role }) {
  const t = useTranslations("entries.merge");
  const tp = useTranslations("entries.profile");
  const crumbs = [{ label: tp("back"), href: "/registration/people" }, { label: t("title") }];
  const sp = useSearchParams();
  const keepId = sp.get("keep") ?? "";
  const removeId = sp.get("remove") ?? "";
  const brief = (id: string) => (id ? `/api/people/person-brief?id=${encodeURIComponent(id)}` : null);
  const keep = useApi<PersonBrief>(brief(keepId)).data ?? null;
  const remove = useApi<PersonBrief>(brief(removeId)).data ?? null;
  const preview = useApi<MergePreview>(keep && remove ? `/api/people/preview-merge?keepId=${encodeURIComponent(keep.id)}&removeId=${encodeURIComponent(remove.id)}` : null).data;
  const shown = keep && remove ? preview : null;

  if (!can({ role }, "users.manage")) {
    return (
      <>
        <PageHeader title={t("title")} crumbs={crumbs} />
        <EmptyState icon={<ShieldCheck />} title={t("adminOnly")} />
      </>
    );
  }

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} crumbs={crumbs} />
      <div className="grid items-start gap-4 md:grid-cols-[1fr_auto_1fr]">
        <MergePicker param="keep" label={t("pickKeep")} person={keepId ? keep : null} excludeId={removeId} />
        <ArrowRight className="mx-auto hidden size-6 rotate-180 self-center text-muted md:block" aria-hidden />
        <MergePicker param="remove" label={t("pickRemove")} person={removeId ? remove : null} excludeId={keepId} />
      </div>

      {shown && (
        <section className="mt-6" aria-labelledby="merge-preview">
          {shown.error === "same" || shown.error === "missing" ? (
            <p role="alert" className="text-sm text-danger">{t(shown.error)}</p>
          ) : shown.error === null ? (
            <Card className="p-5">
              <h2 id="merge-preview" className="mb-3 text-base font-semibold">{t("previewTitle")}</h2>
              {shown.conflictYears.length > 0 ? (
                <div role="alert" className="flex gap-3 rounded-[10px] border border-danger/30 bg-danger-soft p-4">
                  <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                  <div>
                    <p className="font-semibold">{t("conflictTitle")}</p>
                    <p className="mt-1 text-sm text-muted">{t("conflictDesc", { years: [...new Set(shown.conflictYears)].join(", ") })}</p>
                  </div>
                </div>
              ) : (
                <>
                  <ul className="space-y-2 text-sm">
                    <li>{t("move", { count: shown.remove.entries.length, name: name(shown.keep) })}</li>
                    <li>{t("fill", { name: name(shown.keep) })}</li>
                    <li>{t("delete", { name: name(shown.remove), code: shown.remove.personCode })}</li>
                  </ul>
                  {shown.remove.entries.length > 0 && (
                    <ul className="nums mt-3 divide-y divide-border rounded-[10px] border border-border text-sm">
                      {shown.remove.entries.map((e) => (
                        <li key={e.id} className="flex flex-wrap gap-x-3 px-3 py-2"><span className="font-medium">{e.year}</span><span>{e.indexNumber}</span><span className="text-muted">{e.category} · {e.school}</span></li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-5 flex items-center gap-3">
                    <MergeConfirm keepId={shown.keep.id} removeId={shown.remove.id} keepName={name(shown.keep)} removeName={name(shown.remove)} />
                  </div>
                  <p className="mt-4 text-sm text-muted">{t("next")}</p>
                </>
              )}
            </Card>
          ) : null}
        </section>
      )}
    </>
  );
}

export default function MergePage() {
  return <StaffPage need="registration.write">{({ role }) => <Suspense><Merge role={role} /></Suspense>}</StaffPage>;
}
