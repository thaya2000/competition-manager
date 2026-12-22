import type { PrintContext } from "@/lib/api/planning-types";

/** Letterhead shared by all printed documents: edition on the left, document kind on the right. */
export function DocHeader({ ctx, kind }: { ctx: PrintContext; kind: string }) {
  return (
    <div className="pr-head">
      <div className="pr-edition">
        {ctx.editionName}
        {ctx.venue && <small>{ctx.venue}</small>}
      </div>
      <div className="pr-kind">{kind}</div>
    </div>
  );
}

export function MetaItem({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "wide" : undefined}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
