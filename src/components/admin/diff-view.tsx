import { getTranslations } from "next-intl/server";
import { changedCount, diffJson, formatValue, type DiffRow } from "@/lib/diff";
import { cn } from "@/lib/utils";

const ROW_TONE: Record<DiffRow["kind"], string> = {
  added: "bg-success-soft",
  removed: "bg-danger-soft",
  changed: "bg-warning-soft",
  same: "",
};

function Val({ v, strike }: { v: unknown; strike?: boolean }) {
  const s = formatValue(v);
  return <code className={cn("break-all rounded bg-background/70 px-1.5 py-0.5 font-mono text-xs", strike && "line-through opacity-70")}>{s === "" ? "∅" : s}</code>;
}

/** Readable before/after view: one row per JSON path, changed keys highlighted (text label + colour). */
export async function DiffView({ before, after }: { before: unknown; after: unknown }) {
  const t = await getTranslations("admin.audit");
  const rows = diffJson(before, after);
  if (rows.length === 0) return <p className="text-sm text-muted">{t("noChanges")}</p>;
  const hasSame = rows.some((r) => r.kind === "same");
  const label = { added: t("added"), removed: t("removed"), changed: t("changed"), same: "" };
  const render = (r: DiffRow) => (
    <li key={r.path} data-kind={r.kind} className={cn("grid gap-1 px-3 py-2 sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-4", ROW_TONE[r.kind])}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="break-all font-mono text-xs font-medium">{r.path}</span>
        {r.kind !== "same" && <span className="rounded-full bg-card/80 px-1.5 text-[0.6875rem] font-semibold uppercase tracking-wide">{label[r.kind]}</span>}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {r.kind === "changed" && (<><Val v={r.before} strike /><span aria-hidden>→</span><Val v={r.after} /></>)}
        {r.kind === "added" && <Val v={r.after} />}
        {r.kind === "removed" && <Val v={r.before} strike />}
        {r.kind === "same" && <Val v={r.after} />}
      </div>
    </li>
  );
  const changed = rows.filter((r) => r.kind !== "same");
  const same = rows.filter((r) => r.kind === "same");
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-muted">{t("changedKeys", { count: changedCount(rows) })}</p>
      <ul className="divide-y divide-border overflow-hidden rounded-[8px] border border-border">{changed.map(render)}</ul>
      {hasSame && (
        <details className="mt-2">
          <summary className="press flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary">{t("unchanged")} ({same.length})</summary>
          <ul className="divide-y divide-border overflow-hidden rounded-[8px] border border-border">{same.map(render)}</ul>
        </details>
      )}
    </div>
  );
}
