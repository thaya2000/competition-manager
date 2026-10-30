import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

/** "Next:" hint shown at the end of each workflow step. */
export function NextHint({ href, label }: { href: string; label: string }) {
  const t = useTranslations("planning");
  return (
    <Link
      href={href}
      className="press mt-8 flex min-h-11 items-center justify-between gap-3 rounded-[12px] border border-border bg-card px-5 py-3 text-sm shadow-sm [@media(hover:hover)]:hover:bg-primary-soft"
    >
      <span>
        <span className="font-semibold text-primary">{t("next")}</span> {label}
      </span>
      <ArrowRight className="size-4 shrink-0 text-primary" aria-hidden />
    </Link>
  );
}
