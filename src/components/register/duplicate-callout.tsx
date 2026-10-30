"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PersonDetails } from "@/server/queries/people-search";

type Props = {
  exact: PersonDetails[];
  likely: PersonDetails[];
  onUse: (p: PersonDetails) => void;
};

function Row({ p, onUse }: { p: PersonDetails; onUse: (p: PersonDetails) => void }) {
  const t = useTranslations("register");
  return (
    <li className="flex flex-wrap items-center justify-between gap-2">
      <span className="min-w-0 text-sm">
        <span className="font-medium">{p.firstName} {p.lastName}</span>{" "}
        <span className="nums text-muted">{p.personCode} · {p.dateOfBirth}{p.phone ? ` · ${p.phone}` : ""}</span>
      </span>
      <Button type="button" size="sm" variant="secondary" className="min-h-11 sm:min-h-8" onClick={() => onUse(p)}>
        <UserCheck /> {t("duplicates.use")}
      </Button>
    </li>
  );
}

/** Amber callouts. Duplicates never block saving (README 6.1). */
export function DuplicateCallout({ exact, likely, onUse }: Props) {
  const t = useTranslations("register");
  if (exact.length === 0 && likely.length === 0) return null;
  return (
    <div className="space-y-3" aria-live="polite">
      {exact.length > 0 && (
        <div role="alert" className="rounded-[12px] border border-warning/50 bg-warning-soft p-4">
          <p className="flex items-center gap-2 font-semibold text-warning"><AlertTriangle className="size-4" aria-hidden /> {t("duplicates.exactTitle")}</p>
          <p className="mt-1 text-sm text-muted">{t("duplicates.exactBody")}</p>
          <ul className="mt-3 space-y-2">{exact.map((p) => <Row key={p.id} p={p} onUse={onUse} />)}</ul>
        </div>
      )}
      {likely.length > 0 && (
        <div className="rounded-[12px] border border-warning/30 bg-warning-soft/60 p-4">
          <p className="flex items-center gap-2 font-medium text-warning"><AlertTriangle className="size-4" aria-hidden /> {t("duplicates.likelyTitle")}</p>
          <p className="mt-1 text-sm text-muted">{t("duplicates.likelyBody")}</p>
          <ul className="mt-3 space-y-2">{likely.map((p) => <Row key={p.id} p={p} onUse={onUse} />)}</ul>
        </div>
      )}
    </div>
  );
}
