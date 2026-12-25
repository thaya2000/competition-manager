"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { apiPost } from "@/lib/api/client";
import { useTranslations } from "next-intl";
import { Copy, Pencil, Star, Trash2, Award, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/states";
import { Pill } from "@/components/status-badge";
import { deleteTemplate, duplicateTemplate, setDefaultTemplate } from "@/lib/api/setup";

export type TemplateRow = { id: string; name: string; kind: "WINNER" | "PARTICIPATION"; locale: string; isDefault: boolean; used: number };

export function TemplateList({ templates }: { templates: TemplateRow[] }) {
  const t = useTranslations("certificates.templates");
  const tk = useTranslations("certificates.kind");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [toDelete, setToDelete] = useState<TemplateRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const errMsg = (e: string) => (["notFound", "isDefault", "inUse", "noEdition", "invalid"].includes(e) ? t(`editor.errors.${e}` as never) : t("editor.errors.unknown"));

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    setError(null);
    start(async () => {
      try {
        const r = await fn();
        if (!r.ok) setError(errMsg(r.error ?? "unknown"));
        else after?.();
      } catch {
        setError(t("editor.errors.unknown"));
      }
    });
  }

  const client = useQueryClient();
  /** True while a kind and language has no template at all. */
  const missing = (["WINNER", "PARTICIPATION"] as const).some((k) => ["en", "ta"].some((l) => !templates.some((x) => x.kind === k && x.locale === l)));
  const addStarters = () => run(() => apiPost("/api/certificates/add-starter-templates", {}, { quiet: true }).then((r) => ({ ok: !("error" in r && r.error) })), () => void client.invalidateQueries());
  const add = <Button className="h-11" disabled={pending} onClick={addStarters}><Plus aria-hidden />{t("addReadyMade")}</Button>;

  if (templates.length === 0) return <EmptyState icon={<Award />} title={t("emptyTitle")} description={t("emptyDesc")} actions={add} />;

  return (
    <div className="space-y-3">
      {missing && <div className="flex justify-end">{add}</div>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <ul className="grid gap-3 md:grid-cols-2">
        {templates.map((x) => (
          <li key={x.id}>
            <Card className="flex h-full flex-col gap-3 p-4 sm:p-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={x.kind === "WINNER" ? "gold" : "info"}>{tk(x.kind)}</Pill>
                  <Pill tone="neutral">{t(`language.${x.locale === "ta" ? "ta" : "en"}`)}</Pill>
                  {x.isDefault && <Pill tone="success">{t("default")}</Pill>}
                </div>
                <h3 className="mt-2 break-words text-base font-semibold">{x.name}</h3>
                <p className="mt-0.5 text-sm text-muted">{t("usedBy", { count: x.used })}</p>
              </div>
              <div className="mt-auto flex flex-wrap gap-2">
                <Button asChild className="min-h-11"><Link href={`/setup/templates/edit?id=${x.id}`}><Pencil aria-hidden />{t("edit")}</Link></Button>
                {!x.isDefault && (
                  <Button variant="secondary" className="min-h-11" disabled={pending} onClick={() => run(() => setDefaultTemplate(x.id), () => router.refresh())}>
                    <Star aria-hidden />{t("setDefault")}
                  </Button>
                )}
                <Button variant="secondary" className="min-h-11" disabled={pending} onClick={() => run(() => duplicateTemplate(x.id), () => router.refresh())}>
                  <Copy aria-hidden />{t("duplicate")}
                </Button>
                {!x.isDefault && x.used === 0 && (
                  <Button variant="ghost" className="min-h-11 text-danger" disabled={pending} onClick={() => setToDelete(x)}>
                    <Trash2 aria-hidden />{t("delete")}
                  </Button>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("deleteTitle")}
        description={t("deleteDesc")}
        confirmLabel={t("delete")}
        variant="danger"
        onConfirm={async () => {
          const target = toDelete;
          if (!target) return;
          const r = await deleteTemplate(target.id);
          if (!r.ok) {
            setError(errMsg(r.error));
            return;
          }
          router.refresh();
        }}
      />
    </div>
  );
}
