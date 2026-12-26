import Link from "next/link";
import { ArrowRight, Flag, Layers, Split } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { CountsMatrix } from "@/lib/api/planning-types";

/** Heat-intensity capped at 40% so foreground text stays readable in light and dark themes. */
function tint(count: number, max: number) {
  if (count <= 0 || max <= 0) return undefined;
  const pct = Math.max(8, Math.round((count / max) * 40));
  return { background: `linear-gradient(160deg, color-mix(in srgb, var(--primary) ${Math.round(pct / 2)}%, var(--card)), color-mix(in srgb, var(--primary) ${pct}%, var(--card)))` };
}

const DOTS = ["bg-[#6d75f6]", "bg-[#38bdf8]", "bg-[#34d399]", "bg-[#fbbf24]", "bg-[#f472b6]"];

/** Solid once a format is chosen for the event; dashed while it is only a suggestion. */
export function FormatTag({ format, chosen, children }: { format: "SINGLE" | "HEATS_FINAL"; chosen: boolean; children: React.ReactNode }) {
  const Icon = format === "HEATS_FINAL" ? Split : Flag;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-tight", chosen ? "border-transparent bg-primary text-primary-fg" : "border-dashed border-primary/45 bg-card/80 text-primary")}>
      <Icon className="size-3" aria-hidden />
      {children}
    </span>
  );
}

export function CountsMatrixView({ m }: { m: CountsMatrix }) {
  const t = useTranslations("planning");
  const head = "bg-gradient-to-b from-[#5d63ee] to-[#4338ca] py-3.5 font-semibold text-white";
  return (
    <div className="overflow-x-auto rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)]">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{t("counts.caption")}</caption>
        <thead>
          <tr className="text-left">
            <th scope="col" className={cn(head, "sticky left-0 z-10 min-w-36 px-4")}>{t("counts.category")}</th>
            {m.columns.map((c) => <th key={c.code} scope="col" className={cn(head, "min-w-32 px-3 text-center")}>{c.name}</th>)}
            <th scope="col" className={cn(head, "min-w-20 px-4 text-right")}>{t("counts.total")}</th>
          </tr>
        </thead>
        <tbody>
          {m.rows.map((r, row) => (
            <tr key={r.id} className="border-b border-border">
              <th scope="row" className="sticky left-0 z-10 bg-card px-4 py-2 text-left font-semibold">
                <span className="flex items-center gap-2.5">
                  <span aria-hidden className={cn("h-8 w-1.5 shrink-0 rounded-full", DOTS[row % DOTS.length])} />
                  {r.name}
                </span>
              </th>
              {m.columns.map((c) => {
                const cell = r.cells[c.code];
                if (!cell) return <td key={c.code} className="p-1.5 text-center text-muted" aria-label={t("counts.notOffered")}><span className="flex min-h-20 items-center justify-center rounded-[14px] border border-dashed border-border">–</span></td>;
                if (cell.count === 0) return <td key={c.code} className="p-1.5 text-center text-muted"><span className="nums flex min-h-20 items-center justify-center rounded-[14px] border border-dashed border-border">0</span></td>;
                const format = cell.format ?? cell.suggested;
                return (
                  <td key={c.code} className="p-1.5">
                    <Link
                      href={`/competition/planning/competition?id=${cell.competitionId}`}
                      style={tint(cell.count, m.max)}
                      aria-label={t("counts.open", { count: cell.count, category: r.name, competition: c.name })}
                      className="press group relative flex min-h-20 flex-col items-center justify-center gap-1 rounded-[14px] border border-primary/15 px-2 py-2 shadow-sm transition-[box-shadow,border-color,translate] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-primary [@media(hover:hover)]:hover:shadow-[var(--shadow-md)]"
                    >
                      <ArrowRight className="absolute right-2 top-2 size-3.5 text-primary opacity-0 transition-opacity [@media(hover:hover)]:group-hover:opacity-100" aria-hidden />
                      <span className="nums text-2xl font-bold leading-none">{cell.count}</span>
                      <FormatTag format={format} chosen={!!cell.format}>{t(`format.${format}`)}</FormatTag>
                    </Link>
                  </td>
                );
              })}
              <td className="nums px-4 py-2 text-right text-lg font-bold">{r.total}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-primary-soft">
            <th scope="row" className="sticky left-0 z-10 bg-primary-soft px-4 py-3 text-left font-semibold">
              <span className="flex items-center gap-2"><Layers className="size-4 text-primary" aria-hidden />{t("counts.total")}</span>
            </th>
            {m.columns.map((c) => <td key={c.code} className="nums px-3 py-3 text-center font-bold">{m.colTotals[c.code] ?? 0}</td>)}
            <td className="nums px-4 py-3 text-right text-lg font-bold text-primary">{m.grandTotal}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
