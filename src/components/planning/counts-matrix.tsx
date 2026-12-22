import Link from "next/link";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { CountsMatrix } from "@/lib/api/planning-types";

/** Heat-intensity capped at 40% so foreground text stays readable in light and dark themes. */
function tint(count: number, max: number) {
  if (count <= 0 || max <= 0) return undefined;
  const pct = Math.max(8, Math.round((count / max) * 40));
  return { background: `color-mix(in srgb, var(--primary) ${pct}%, var(--card))` };
}

export function CountsMatrixView({ m }: { m: CountsMatrix }) {
  const t = useTranslations("planning");
  return (
    <div className="overflow-x-auto rounded-[12px] border border-border bg-card shadow-sm">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{t("counts.caption")}</caption>
        <thead>
          <tr className="border-b border-border text-left">
            <th scope="col" className="sticky left-0 z-10 min-w-36 bg-card px-4 py-3 font-medium text-muted">{t("counts.category")}</th>
            {m.columns.map((c) => (
              <th key={c.code} scope="col" className="min-w-28 px-3 py-3 text-center font-medium text-muted">{c.name}</th>
            ))}
            <th scope="col" className="min-w-20 px-4 py-3 text-right font-medium text-muted">{t("counts.total")}</th>
          </tr>
        </thead>
        <tbody>
          {m.rows.map((r) => (
            <tr key={r.id} className="border-b border-border last:border-b-0">
              <th scope="row" className="sticky left-0 z-10 bg-card px-4 py-2 text-left font-medium">
                <span className="nums mr-2 text-xs text-muted">{r.code}</span>
                {r.name}
              </th>
              {m.columns.map((c) => {
                const cell = r.cells[c.code];
                if (!cell) return <td key={c.code} className="px-1 py-1 text-center text-muted" aria-label={t("counts.notOffered")}>·</td>;
                if (cell.count === 0) return <td key={c.code} className="px-1 py-1 text-center text-muted"><span className="nums">0</span></td>;
                return (
                  <td key={c.code} className="p-1">
                    <Link
                      href={`/competition/planning/competition?id=${cell.competitionId}`}
                      style={tint(cell.count, m.max)}
                      aria-label={t("counts.open", { count: cell.count, category: r.name, competition: c.name })}
                      className="press flex min-h-14 flex-col items-center justify-center rounded-[8px] px-2 py-1.5 [@media(hover:hover)]:hover:ring-2 [@media(hover:hover)]:hover:ring-primary"
                    >
                      <span className="nums text-lg font-semibold leading-tight">{cell.count}</span>
                      <span className={cn("text-[11px] leading-tight", cell.format ? "font-medium" : "text-muted")}>
                        {cell.format ? t(`format.${cell.format}`) : t("counts.suggested", { format: t(`format.${cell.suggested}`) })}
                      </span>
                    </Link>
                  </td>
                );
              })}
              <td className="nums px-4 py-2 text-right font-semibold">{r.total}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border bg-background/60">
            <th scope="row" className="sticky left-0 z-10 bg-card px-4 py-3 text-left font-medium">{t("counts.total")}</th>
            {m.columns.map((c) => (
              <td key={c.code} className="nums px-3 py-3 text-center font-semibold">{m.colTotals[c.code] ?? 0}</td>
            ))}
            <td className="nums px-4 py-3 text-right font-bold">{m.grandTotal}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
