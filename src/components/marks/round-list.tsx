import Link from "next/link";
import { ArrowRight, Keyboard } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import type { MarkableRound } from "@/server/queries/marks";

/** Step 1 of mark entry: pick a round. Grouped by age category. */
export async function RoundList({ rounds }: { rounds: MarkableRound[] }) {
  const t = await getTranslations("marks");
  if (rounds.length === 0) {
    return <EmptyState icon={<Keyboard />} title={t("empty.title")} description={t("empty.body")} />;
  }
  const groups = new Map<string, MarkableRound[]>();
  for (const r of rounds) groups.set(r.category, [...(groups.get(r.category) ?? []), r]);
  return (
    <div className="space-y-8">
      {[...groups].map(([category, list]) => (
        <section key={category} aria-labelledby={`cat-${category}`}>
          <h2 id={`cat-${category}`} className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">{category}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((r) => (
              <li key={r.id}>
                <Link href={`/competition/marks?round=${r.id}`} className="press block rounded-[12px] focus-visible:outline-offset-2">
                  <Card className="h-full p-4 [@media(hover:hover)]:hover:border-primary">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold leading-tight">{r.competition}</p>
                        <p className="mt-0.5 text-sm text-muted">{r.label}{r.roomName ? ` · ${r.roomName}` : ""}</p>
                      </div>
                      <StatusBadge status={r.status} />
                    </div>
                    <div className="mt-4 flex items-center justify-between text-sm">
                      <span className="nums text-muted">
                        {t("card.sheets", { done: r.submitted, total: r.judges })} · {t("card.seats", { count: r.seats })}
                      </span>
                      <ArrowRight className="size-4 text-primary" aria-hidden />
                    </div>
                    {r.markSource === "DIGITAL" && <p className="mt-2 text-xs font-medium text-warning">{t("card.digital")}</p>}
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
