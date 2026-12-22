"use client";

import { editionLabel } from "@/domain/editionLabel";
import { DateField } from "@/components/ui/date-field";
import Link from "next/link";
import { Filter, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import type { AuditFilters } from "@/lib/api/admin";

/** Plain GET form: filters live in the URL, so pages are shareable and need no client state. */
export function AuditFiltersForm({ values, editions }: { values: AuditFilters; editions: { id: string; year: number; name: string }[] }) {
  const t = useTranslations("admin.audit");
  return (
    <Card className="mb-4 p-4 sm:p-5">
      <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label={t("actor")} htmlFor="f-actor"><Input id="f-actor" name="actor" defaultValue={values.actor} placeholder={t("actorPh")} className="h-11" /></Field>
        <Field label={t("action")} htmlFor="f-action"><Input id="f-action" name="action" defaultValue={values.action} placeholder={t("actionPh")} autoCapitalize="none" className="h-11" /></Field>
        <Field label={t("entity")} htmlFor="f-entity"><Input id="f-entity" name="entity" defaultValue={values.entity} placeholder={t("entityPh")} className="h-11" /></Field>
        <Field label={t("from")} htmlFor="f-from"><DateField id="f-from" name="from" defaultValue={values.from} /></Field>
        <Field label={t("to")} htmlFor="f-to"><DateField id="f-to" name="to" defaultValue={values.to} /></Field>
        <Field label={t("edition")} htmlFor="f-edition">
          <Select id="f-edition" name="edition" defaultValue={values.edition ?? ""} className="h-11">
            <option value="">{t("allEditions")}</option>
            {editions.map((e) => <option key={e.id} value={e.id}>{editionLabel(e.year, e.name)}</option>)}
          </Select>
        </Field>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-6">
          <Button type="submit" className="h-11"><Filter aria-hidden />{t("apply")}</Button>
          <Button asChild variant="ghost" className="h-11"><Link href="/admin/audit"><X aria-hidden />{t("clear")}</Link></Button>
        </div>
      </form>
    </Card>
  );
}
