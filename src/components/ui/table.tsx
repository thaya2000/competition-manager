import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * USAGE (simple static tables; use DataTable for search/sort/paging):
 *   <TableWrap><Table><THead><TR><TH>Name</TH></TR></THead><TBody><TR><TD>..</TD></TR></TBody></Table></TableWrap>
 * TableWrap gives the card border and horizontal scroll on phones. Numbers: add className="nums text-right".
 */
export function TableWrap({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("overflow-x-auto rounded-[12px] border border-border bg-card shadow-[var(--shadow-sm)]", className)} {...p} />;
}
export function Table({ className, ...p }: React.TableHTMLAttributes<HTMLTableElement>) {
  return <table className={cn("w-full border-collapse text-sm", className)} {...p} />;
}
export function THead({ className, ...p }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("bg-background/60", className)} {...p} />;
}
export function TBody(p: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody {...p} />;
}
export function TR({ className, ...p }: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("border-b border-border last:border-0", className)} {...p} />;
}
export function TH({ className, scope = "col", ...p }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope={scope} className={cn("whitespace-nowrap border-b border-border px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted", className)} {...p} />;
}
export function TD({ className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-3 py-3 align-middle", className)} {...p} />;
}
