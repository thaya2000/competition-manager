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

const DOTS = ["bg-[#ee8a3c]", "bg-[#a8a29e]", "bg-[#34d399]", "bg-[#fbbf24]", "bg-[#2dd4bf]"];

/** How an event is run. Dashed while it is the automatic single round nobody chose. */
export function RoundsTag({ heats, chosen }: { heats: number; chosen: boolean }) {
  const t = useTranslations("planning");
  const Icon = heats > 0 ? Split : Flag;
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 text-[10px] font-semibold leading-4 text-primary",
      chosen ? "border-primary/25 bg-card/80" : "border-dashed border-primary/50")}>
      <Icon className="size-2.5" aria-hidden />
      {heats > 0 ? t("counts.heats", { count: heats }) : t("format.SINGLE")}
    </span>
  );
}

export function CountsMatrixView({ m }: { m: CountsMatrix }) {
  const t = useTranslations("planning");
  // one-line cells, so many categories fit without scrolling
  const head = "sticky top-0 bg-gradient-to-b from-[#d0611c] to-[#b4470f] py-2 text-[13px] font-semibold text-white";
  const cellPad = "px-1 py-0.5";
  const cellHeight = "min-h-11 md:min-h-8"; // 44px touch target on phones
  const foot = "sticky bottom-0 bg-primary-soft py-1.5";
  return (
    <div className="min-h-24 shrink overflow-auto overscroll-contain rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)]">
      <table className="w-full border-separate border-spacing-0 text-[13px]">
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
              <th scope="row" className={cn("sticky left-0 z-10 bg-card px-4 text-left font-semibold", "py-0.5 text-[13px]")}>
                <span className="flex items-center gap-2.5">
                  <span aria-hidden className={cn("h-4 w-1 shrink-0 rounded-full", DOTS[row % DOTS.length])} />
                  {r.name}
                </span>
              </th>
              {m.columns.map((c) => {
                const cell = r.cells[c.code];
                if (!cell) return <td key={c.code} className={cn(cellPad, "text-center text-muted")} aria-label={t("counts.notOffered")}><span className={cn("flex items-center justify-center rounded-[10px] border border-dashed border-border", cellHeight)}>–</span></td>;
                if (cell.count === 0) return <td key={c.code} className={cn(cellPad, "text-center text-muted")}><span className={cn("nums flex items-center justify-center rounded-[10px] border border-dashed border-border", cellHeight)}>0</span></td>;
                return (
                  <td key={c.code} className={cellPad}>
                    <Link
                      href={`/competition/planning/competition?id=${cell.competitionId}`}
                      style={tint(cell.count, m.max)}
                      aria-label={t("counts.open", { count: cell.count, category: r.name, competition: c.name })}
                      className={cn("press group relative flex items-center justify-center rounded-[10px] border border-primary/15 px-2 shadow-sm transition-[box-shadow,border-color,translate] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-primary [@media(hover:hover)]:hover:shadow-[var(--shadow-md)]", cellHeight, "gap-1.5")}
                    >
                      <ArrowRight className={cn("absolute right-1 top-1/2 -translate-y-1/2 size-3 text-primary opacity-0 transition-opacity [@media(hover:hover)]:group-hover:opacity-100")} aria-hidden />
                      <span className={"nums text-sm font-bold leading-none"}>{cell.count}</span>
                      {cell.roundCount > 0 && <RoundsTag heats={cell.heatCount} chosen={!!cell.format} />}
                    </Link>
                  </td>
                );
              })}
              <td className={"nums px-4 py-0.5 text-right text-sm font-bold"}>{r.total}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className={cn(foot, "left-0 z-30 px-4 text-left font-semibold")}>
              <span className="flex items-center gap-2"><Layers className="size-4 text-primary" aria-hidden />{t("counts.total")}</span>
            </th>
            {m.columns.map((c) => <td key={c.code} className={cn(foot, "nums z-20 px-3 text-center font-bold")}>{m.colTotals[c.code] ?? 0}</td>)}
            <td className={cn(foot, "nums z-20 px-4 text-right text-base font-bold text-primary")}>{m.grandTotal}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
