"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";
import type { PersonDetails } from "@/lib/api/registration-types";

type Props = {
  exact: PersonDetails[];
  likely: PersonDetails[];
  onUse: (p: PersonDetails) => void;
};

function Strip({ people, title, body, exact, onUse }: { people: PersonDetails[]; title: string; body: string; exact?: boolean; onUse: (p: PersonDetails) => void }) {
  const t = useTranslations("register");
  return (
    <div role={exact ? "alert" : undefined} className={cn("rounded-[12px] border px-3 py-1", exact ? "border-warning/50 bg-warning-soft" : "border-warning/30 bg-warning-soft/60")}>
      <div className="flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden />
        <p className="text-sm font-semibold text-warning">{title}</p>
        <InfoHint>{body}</InfoHint>
      </div>
      {/* one line each; more than a couple scroll inside the box */}
      <ul className="max-h-24 overflow-y-auto">
        {people.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-sm">
              <span className="font-medium">{p.firstName} {p.lastName}</span>{" "}
              <span className="nums text-muted">{p.personCode}, {p.dateOfBirth}{p.phone ? `, ${p.phone}` : ""}</span>
            </span>
            <Button type="button" size="sm" variant="secondary" className="min-h-11 shrink-0 sm:min-h-8 pointer-coarse:min-h-11" onClick={() => onUse(p)}>
              <UserCheck /> {t("duplicates.use")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Amber callouts. Duplicates never block saving (README 6.1). */
export function DuplicateCallout({ exact, likely, onUse }: Props) {
  const t = useTranslations("register");
  if (exact.length === 0 && likely.length === 0) return null;
  return (
    <div className="space-y-2" aria-live="polite">
      {exact.length > 0 && <Strip exact people={exact} title={t("duplicates.exactTitle")} body={t("duplicates.exactBody")} onUse={onUse} />}
      {likely.length > 0 && <Strip people={likely} title={t("duplicates.likelyTitle")} body={t("duplicates.likelyBody")} onUse={onUse} />}
    </div>
  );
}
