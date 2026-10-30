"use client";

import { useL } from "./hooks";
import { ResultCardView } from "./result-card";
import type { ResultCard } from "@/server/queries/dashboard";

/** Published winners grouped by age category. Name, school and place only (the query strips scores). */
export function PublicResults({ cards }: { cards: ResultCard[] }) {
  const l = useL();
  const groups: { key: string; title: string; cards: ResultCard[] }[] = [];
  for (const c of cards) {
    const title = l(c.category);
    const g = groups.find((x) => x.title === title);
    if (g) g.cards.push(c);
    else groups.push({ key: c.roundId, title, cards: [c] });
  }
  return (
    <div className="space-y-10">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.title}>
          <h2 className="mb-4 text-xl font-semibold">{g.title}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {g.cards.map((c, i) => (
              <ResultCardView key={c.roundId} card={c} style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
