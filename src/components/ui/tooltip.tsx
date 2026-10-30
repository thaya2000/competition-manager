"use client";

import * as React from "react";
import * as T from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils";
import "./overlay.css";

/**
 * USAGE: <Tooltip content={t("hint")}><Button .../></Tooltip>   (wrap the app once in <TooltipProvider> if you want shared delay;
 * Tooltip includes its own provider so it also works standalone). `tone="danger"` gives the red validation tooltip.
 * Hover/focus only; never put essential information solely in a tooltip (touch devices do not show it).
 */
export function Tooltip({
  content, children, side = "top", tone = "default", open, className,
}: {
  content: React.ReactNode;
  children: React.ReactElement;
  side?: "top" | "bottom" | "left" | "right";
  tone?: "default" | "danger";
  open?: boolean;
  className?: string;
}) {
  const empty = content == null || content === "";
  return (
    <T.Provider delayDuration={300} skipDelayDuration={200}>
      <T.Root open={empty ? false : open}>
        <T.Trigger asChild>{children}</T.Trigger>
        <T.Portal>
          <T.Content
            side={side}
            sideOffset={6}
            collisionPadding={8}
            className={cn(
              "ov-tip z-[60] max-w-xs rounded-[8px] px-2.5 py-1.5 text-xs font-medium shadow-[var(--shadow-md)]",
              tone === "danger" ? "bg-danger text-white" : "bg-foreground text-background",
              className,
            )}
          >
            {content}
            <T.Arrow className={tone === "danger" ? "fill-danger" : "fill-foreground"} />
          </T.Content>
        </T.Portal>
      </T.Root>
    </T.Provider>
  );
}
