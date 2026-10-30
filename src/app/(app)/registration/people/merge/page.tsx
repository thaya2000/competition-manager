import { getTranslations } from "next-intl/server";
import { AlertTriangle, ArrowRight, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Card } from "@/components/ui/card";
import { MergeConfirm } from "@/components/entries/merge-confirm";
import { MergePicker } from "@/components/entries/merge-picker";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { personBrief, previewMerge } from "@/server/queries/people";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

export default async function MergePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const t = await getTranslations("entries.merge");
  const crumbs = [{ label: (await getTranslations("entries.profile"))("back"), href: "/registration/people" }, { label: t("title") }];

  if (!can(user, "users.manage")) {
    return (
      <>
        <PageHeader title={t("title")} crumbs={crumbs} />
        <EmptyState icon={<ShieldCheck />} title={t("adminOnly")} />
      </>
    );
  }

  const sp = await searchParams;
  const keepId = one(sp.keep);
  const removeId = one(sp.remove);
  const [keep, remove] = await Promise.all([keepId ? personBrief(keepId) : null, removeId ? personBrief(removeId) : null]);
  const preview = keep && remove ? await previewMerge(keep.id, remove.id) : null;
  const name = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} crumbs={crumbs} />
      <div className="grid items-start gap-4 md:grid-cols-[1fr_auto_1fr]">
        <MergePicker param="keep" label={t("pickKeep")} person={keep} excludeId={removeId} />
        <ArrowRight className="mx-auto hidden size-6 rotate-180 self-center text-muted md:block" aria-hidden />
        <MergePicker param="remove" label={t("pickRemove")} person={remove} excludeId={keepId} />
      </div>

      {preview && (
        <section className="mt-6" aria-labelledby="merge-preview">
          {preview.error === "same" || preview.error === "missing" ? (
            <p role="alert" className="text-sm text-danger">{t(preview.error)}</p>
          ) : preview.error === null ? (
            <Card className="p-5">
              <h2 id="merge-preview" className="mb-3 text-base font-semibold">{t("previewTitle")}</h2>
              {preview.conflictYears.length > 0 ? (
                <div role="alert" className="flex gap-3 rounded-[10px] border border-danger/30 bg-danger-soft p-4">
                  <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                  <div>
                    <p className="font-semibold">{t("conflictTitle")}</p>
                    <p className="mt-1 text-sm text-muted">{t("conflictDesc", { years: [...new Set(preview.conflictYears)].join(", ") })}</p>
                  </div>
                </div>
              ) : (
                <>
                  <ul className="space-y-2 text-sm">
                    <li>{t("move", { count: preview.remove.entries.length, name: name(preview.keep) })}</li>
                    <li>{t("fill", { name: name(preview.keep) })}</li>
                    <li>{t("delete", { name: name(preview.remove), code: preview.remove.personCode })}</li>
                  </ul>
                  {preview.remove.entries.length > 0 && (
                    <ul className="nums mt-3 divide-y divide-border rounded-[10px] border border-border text-sm">
                      {preview.remove.entries.map((e) => (
                        <li key={e.id} className="flex flex-wrap gap-x-3 px-3 py-2"><span className="font-medium">{e.year}</span><span>{e.indexNumber}</span><span className="text-muted">{e.category} · {e.school}</span></li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-5 flex items-center gap-3">
                    <MergeConfirm keepId={preview.keep.id} removeId={preview.remove.id} keepName={name(preview.keep)} removeName={name(preview.remove)} />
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
