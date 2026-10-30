import { ChevronDown } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { DiffView } from "./diff-view";

export type AuditRowData = {
  id: string; at: Date; actorType: string; actorName: string | null; actorId: string | null;
  action: string; entityType: string; entityId: string; reason: string | null; before: unknown; after: unknown;
};

/** Read-only timeline. Expansion uses native <details>, so it works without client JS and exposes no mutation. */
export async function AuditTimeline({ rows }: { rows: AuditRowData[] }) {
  const t = await getTranslations("admin.audit");
  const f = await getFormatter();
  return (
    <Card className="overflow-hidden">
      <ol className="divide-y divide-border">
        {rows.map((r) => {
          const actor = r.actorName ?? (r.actorType === "system" ? t("system") : r.actorType === "judge" ? t("judge") : r.actorId ?? "-");
          const hasData = r.before != null || r.after != null;
          return (
            <li key={r.id}>
              <details className="group">
                <summary className="press flex min-h-14 cursor-pointer list-none items-start gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                  <span aria-hidden className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">{actor.trim().charAt(0).toUpperCase() || "?"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <code className="rounded bg-primary-soft px-1.5 py-0.5 font-mono text-xs font-medium text-primary">{r.action}</code>
                      <span className="break-words text-sm font-medium">{r.entityType}</span>
                      <span className="break-all font-mono text-xs text-muted">{r.entityId}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-muted"><span className="break-words">{actor}</span> · <time dateTime={r.at.toISOString()} className="nums">{f.dateTime(r.at, { dateStyle: "medium", timeStyle: "medium" })}</time></span>
                    {r.reason && <span className="mt-1 block break-words text-sm"><span className="text-muted">{t("reason")}: </span>{r.reason}</span>}
                  </span>
                  <ChevronDown aria-hidden className="mt-2 size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
                  <span className="sr-only">{t("details")}</span>
                </summary>
                <div className="border-t border-border bg-background/60 px-4 py-4 sm:pl-16">
                  {hasData ? <DiffView before={r.before} after={r.after} /> : <p className="text-sm text-muted">{t("noChanges")}</p>}
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
