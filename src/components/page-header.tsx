import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { InfoHint } from "./ui/info-hint";

export type Crumb = { label: string; href?: string };

/** Breadcrumb, title, description, primary action on the right (README 8.5). */
export function PageHeader({ title, description, crumbs, actions }: { title: string; description?: string; crumbs?: Crumb[]; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {crumbs && crumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-1 text-xs text-muted">
            {crumbs.map((c, i) => (
              <span key={i} className="inline-flex items-center gap-1">
                {c.href ? <Link href={c.href} className="py-1 pointer-coarse:-my-3.5 pointer-coarse:py-3.5 [@media(hover:hover)]:hover:text-foreground">{c.label}</Link> : <span>{c.label}</span>}
                {i < crumbs.length - 1 && <ChevronRight className="size-3" aria-hidden />}
              </span>
            ))}
          </nav>
        )}
        <div className="flex items-center gap-2">
          <h1 className="min-w-0 text-[1.75rem] font-semibold sm:text-[2rem]">{title}</h1>
          {description && <InfoHint>{description}</InfoHint>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
