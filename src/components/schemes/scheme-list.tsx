"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Copy, ListChecks, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Pill } from "@/components/status-badge";
import { localized } from "@/lib/i18n/localized";
import { deleteScheme, duplicateScheme } from "@/lib/api/setup";
import type { SchemeListItem } from "@/lib/api/setup-types";

export function SchemeList({ items }: { items: SchemeListItem[] }) {
  const t = useTranslations("schemes");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<SchemeListItem | null>(null);

  const duplicate = (id: string) => {
    setBusy(id);
    start(async () => {
      const r = await duplicateScheme(id);
      setBusy(null);
      if (r.ok) { toast.success(t("toast.duplicated")); router.push(`/setup/schemes/edit?id=${r.id}`); }
      else toast.error(t(`errors.${r.error}`));
    });
  };
  const confirmDelete = () => {
    if (!toDelete) return;
    const id = toDelete.id;
    start(async () => {
      const r = await deleteScheme(id);
      setToDelete(null);
      if (r.ok) { toast.success(t("toast.deleted")); router.refresh(); }
      else toast.error(t(`errors.${r.error}`));
    });
  };

  return (
    <>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((s) => {
          const inUse = s.competitions > 0 || s.rounds > 0;
          return (
            <li key={s.id}>
              <Card className="flex h-full flex-col gap-4 p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"><ListChecks className="size-5" aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/setup/schemes/edit?id=${s.id}`} className="block break-words text-base font-semibold [@media(hover:hover)]:hover:text-primary">
                      {localized(locale, s.name, s.nameTa)}
                    </Link>
                    <p className="nums mt-0.5 text-sm text-muted">{t("list.criteria", { count: s.criteriaCount })} · {t("list.total", { total: s.total })}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {s.competitions > 0 && <Pill tone="info">{t("list.competitions", { count: s.competitions })}</Pill>}
                  {s.rounds > 0 && <Pill tone="info">{t("list.rounds", { count: s.rounds })}</Pill>}
                  {!inUse && <Pill>{t("list.unused")}</Pill>}
                  {s.locked && <Pill tone="warning">{t("list.marked")}</Pill>}
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button asChild variant="secondary" className="min-h-11"><Link href={`/setup/schemes/edit?id=${s.id}`}><Pencil aria-hidden />{t("list.open")}</Link></Button>
                  <Button variant="ghost" className="min-h-11" loading={pending && busy === s.id} onClick={() => duplicate(s.id)}><Copy aria-hidden />{t("list.duplicate")}</Button>
                  {!inUse && <Button variant="ghost" className="min-h-11 text-danger" onClick={() => setToDelete(s)}><Trash2 aria-hidden />{t("list.delete")}</Button>}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      <Dialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        size="sm"
        title={t("deleteDialog.title")}
        description={toDelete ? t("deleteDialog.body", { name: localized(locale, toDelete.name, toDelete.nameTa) }) : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setToDelete(null)}>{t("copyDialog.cancel")}</Button>
            <Button variant="danger" loading={pending} onClick={confirmDelete}>{t("deleteDialog.confirm")}</Button>
          </>
        }
      />
    </>
  );
}
