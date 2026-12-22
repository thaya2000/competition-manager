"use client";

import * as React from "react";
import * as P from "@radix-ui/react-popover";
import { Lightbulb } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import "./overlay.css";

/** An explanation kept out of the way: a bulb that opens on hover, or on tap and keyboard. */
export function InfoHint({ children, className }: { children: React.ReactNode; className?: string }) {
  const t = useTranslations("ui.hint");
  const [open, setOpen] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const hover = (next: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), next ? 80 : 200);
  };
  React.useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <P.Root open={open} onOpenChange={setOpen}>
      <P.Trigger asChild>
        <button
          type="button"
          aria-label={t("label")}
          onPointerEnter={hover(true)}
          onPointerLeave={hover(false)}
          onClick={(e) => { e.preventDefault(); clearTimeout(timer.current); setOpen((o) => !o); }}
          className={cn("relative inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle text-accent transition-colors before:absolute before:-inset-2 before:content-[''] [@media(hover:hover)]:hover:bg-accent-soft data-[state=open]:bg-accent-soft", className)}
        >
          <Lightbulb className="size-4" aria-hidden />
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content side="top" sideOffset={8} collisionPadding={8} onPointerEnter={hover(true)} onPointerLeave={hover(false)} onOpenAutoFocus={(e) => e.preventDefault()} className="ov-menu ov-glass z-[60] max-w-[18rem] px-3.5 py-3 text-sm font-normal normal-case leading-relaxed tracking-normal text-foreground">
          <span className="flex gap-2.5"><Lightbulb className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden /><span>{children}</span></span>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
