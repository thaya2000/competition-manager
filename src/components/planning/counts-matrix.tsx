import Link from "next/link";
import { ArrowRight, CircleAlert, Flag, Layers, Split } from "lucide-react";
import { useTranslations } from "next-intl";
import { stepOf, type RoundStep } from "@/domain/roundStep";
import { cn } from "@/lib/utils";
import type { CountsMatrix } from "@/lib/api/planning-types";

/** Heat-intensity capped at 40% so foreground text stays readable in light and dark themes. */
function tint(count: number, max: number) {
  if (count <= 0 || max <= 0) return undefined;
  const pct = Math.max(8, Math.round((count / max) * 40));
  return { background: `linear-gradient(160deg, color-mix(in srgb, var(--primary) ${Math.round(pct / 2)}%, var(--card)), color-mix(in srgb, var(--primary) ${pct}%, var(--card)))` };
}

const DOTS = ["bg-[#ee8a3c]", "bg-[#a8a29e]", "bg-[#34d399]", "bg-[#fbbf24]", "bg-[#2dd4bf]"];

const TAG: Record<RoundStep | "notPlanned", string> = {
  notPlanned: "border-warning bg-warning-soft text-foreground",
  notSeated: "border-muted/50 bg-card text-foreground",
  seated: "border-transparent bg-info text-white",
  marking: "border-transparent bg-primary text-primary-fg",
  done: "border-transparent bg-success text-white",
};

/** Where an event stands: the same words as the Rounds page. */
export function ProgressTag({ step }: { step: RoundStep | "notPlanned" }) {
  const t = useTranslations("planning");
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold leading-tight", TAG[step])}>
      {step === "notPlanned" && <CircleAlert className="size-3 text-warning" aria-hidden />}
      {step === "notPlanned" ? t("counts.notPlanned") : t(`rounds.step.${step}`)}
    </span>
  );
}

export function CountsMatrixView({ m }: { m: CountsMatrix }) {
  const t = useTranslations("planning");
  // Many categories: one-line cells, so more rows show before the grid scrolls.
  const dense = m.rows.length > 5;
  const head = cn("sticky top-0 bg-gradient-to-b from-[#d0611c] to-[#b4470f] font-semibold text-white", dense ? "py-2.5" : "py-3.5");
  const cellPad = dense ? "p-1" : "p-1.5";
  const cellHeight = dense ? "min-h-11" : "min-h-20";
  const foot = cn("sticky bottom-0 bg-primary-soft", dense ? "py-2" : "py-3");
  return (
    <div className="min-h-64 shrink overflow-auto overscroll-contain rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)]">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">{t("counts.caption")}</caption>
        <thead>
          <tr className="text-left">
            <th scope="col" className={cn(head, "left-0 z-30 min-w-36 px-4")}>{t("counts.category")}</th>
            {m.columns.map((c) => <th key={c.code} scope="col" className={cn(head, "z-20 min-w-32 px-3 text-center")}>{c.name}</th>)}
            <th scope="col" className={cn(head, "z-20 min-w-20 px-4 text-right")}>{t("counts.total")}</th>
          </tr>
        </thead>
        <tbody>
          {m.rows.map((r, row) => (
            <tr key={r.id} className="[&>*]:border-b [&>*]:border-border">
              <th scope="row" className={cn("sticky left-0 z-10 bg-card px-4 text-left font-semibold", dense ? "py-1" : "py-2")}>
                <span className="flex items-center gap-2.5">
                  <span aria-hidden className={cn("w-1.5 shrink-0 rounded-full", dense ? "h-6" : "h-8", DOTS[row % DOTS.length])} />
                  {r.name}
                </span>
              </th>
              {m.columns.map((c) => {
                const cell = r.cells[c.code];
                if (!cell) return <td key={c.code} className={cn(cellPad, "text-center text-muted")} aria-label={t("counts.notOffered")}><span className={cn("flex items-center justify-center rounded-[14px] border border-dashed border-border", cellHeight)}>–</span></td>;
                if (cell.count === 0) return <td key={c.code} className={cn(cellPad, "text-center text-muted")}><span className={cn("nums flex items-center justify-center rounded-[14px] border border-dashed border-border", cellHeight)}>0</span></td>;
                return (
                  <td key={c.code} className={cellPad}>
                    <Link
                      href={`/competition/planning/competition?id=${cell.competitionId}`}
                      style={tint(cell.count, m.max)}
                      aria-label={t("counts.open", { count: cell.count, category: r.name, competition: c.name })}
                      className={cn("press group relative flex items-center justify-center rounded-[14px] border px-2", cell.roundCount ? "border-primary/15" : "border-2 border-dashed border-warning/70",
                        " shadow-sm transition-[box-shadow,border-color,translate] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-primary [@media(hover:hover)]:hover:shadow-[var(--shadow-md)]", cellHeight, dense ? "gap-2 py-1" : "flex-col gap-1 py-2")}
                    >
                      <ArrowRight className={cn("absolute right-2 ", dense ? "top-1/2 -translate-y-1/2" : "top-2", "size-3.5 text-primary opacity-0 transition-opacity [@media(hover:hover)]:group-hover:opacity-100")} aria-hidden />
                      <span className={cn("nums font-bold leading-none", dense ? "text-lg" : "text-2xl")}>{cell.count}</span>
                      {cell.roundCount > 0 && cell.format && (
                        <span className="flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-muted" title={t(`format.${cell.format}`)}>
                          {cell.format === "HEATS_FINAL" ? <Split className="size-3" aria-hidden /> : <Flag className="size-3" aria-hidden />}
                          <span className={dense ? "sr-only" : undefined}>{t(`format.${cell.format}`)}</span>
                        </span>
                      )}
                      <ProgressTag step={cell.roundCount ? stepOf(cell.status ?? "DRAFT") : "notPlanned"} />
                    </Link>
                  </td>
                );
              })}
              <td className={cn("nums px-4 text-right font-bold", dense ? "py-1 text-base" : "py-2 text-lg")}>{r.total}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className={cn(foot, "left-0 z-30 px-4 text-left font-semibold")}>
              <span className="flex items-center gap-2"><Layers className="size-4 text-primary" aria-hidden />{t("counts.total")}</span>
            </th>
            {m.columns.map((c) => <td key={c.code} className={cn(foot, "nums z-20 px-3 text-center font-bold")}>{m.colTotals[c.code] ?? 0}</td>)}
            <td className={cn(foot, "nums z-20 px-4 text-right text-lg font-bold text-primary")}>{m.grandTotal}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
