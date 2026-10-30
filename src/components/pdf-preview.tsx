"use client";

import * as React from "react";
import { ExternalLink, Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/states";
import { cn } from "@/lib/utils";

/**
 * USAGE: <PdfPreview src="/api/print/heat/123" title={t("heatSheet")} />
 * Same-origin PDF in an iframe with Print (prints the iframe) and Open-in-new-tab buttons. Shows a skeleton until loaded.
 */
export function PdfPreview({ src, title, className, heightClass = "h-[70dvh]" }: { src: string; title: string; className?: string; heightClass?: string }) {
  const t = useTranslations("ui");
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = React.useState(false);

  const print = () => {
    try {
      frame.current?.contentWindow?.focus();
      frame.current?.contentWindow?.print();
    } catch {
      window.open(src, "_blank", "noopener");
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 text-sm font-semibold">{title}</h3>
        <div className="flex gap-2">
          <Button variant="secondary" className="h-11 md:h-10" onClick={print} disabled={!loaded}><Printer aria-hidden />{t("pdf.print")}</Button>
          <Button variant="secondary" className="h-11 md:h-10" asChild>
            <a href={src} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden />{t("pdf.open")}</a>
          </Button>
        </div>
      </div>
      <div className={cn("relative overflow-hidden rounded-[12px] border border-border bg-card", heightClass)}>
        {!loaded && (
          <div className="absolute inset-0 space-y-3 p-6" role="status" aria-label={t("pdf.loading")}>
            <Skeleton className="h-6 w-1/3" /><Skeleton className="h-4" /><Skeleton className="h-4 w-5/6" /><Skeleton className="h-4 w-2/3" />
          </div>
        )}
        <iframe ref={frame} src={src} title={title} onLoad={() => setLoaded(true)} className="size-full" />
      </div>
    </div>
  );
}
