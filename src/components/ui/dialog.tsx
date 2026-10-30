"use client";

import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import "./overlay.css";

export const DialogRoot = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogOverlay({ className, ...p }: React.ComponentProps<typeof D.Overlay>) {
  return <D.Overlay className={cn("ov-overlay fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]", className)} {...p} />;
}

const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" } as const;

/**
 * USAGE:
 *   <Dialog open={open} onOpenChange={setOpen} title={t("x")} description={t("y")} footer={<Button>..</Button>}>body</Dialog>
 * Controlled or uncontrolled (pass `trigger`). `size` sm|md|lg|xl. Scrolls internally; title is required for a11y.
 */
export function Dialog({
  open, onOpenChange, trigger, title, description, children, footer, size = "md", className, hideClose,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  size?: keyof typeof widths;
  className?: string;
  hideClose?: boolean;
}) {
  const t = useTranslations("ui");
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <D.Trigger asChild>{trigger}</D.Trigger>}
      <D.Portal>
        <DialogOverlay />
        <D.Content
          className={cn(
            "ov-dialog fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[16px] border border-border bg-card shadow-[var(--shadow-lg)]",
            widths[size],
            className,
          )}
        >
          <div className="flex items-start gap-3 px-5 pb-2 pt-5">
            <div className="min-w-0 flex-1">
              <D.Title className="text-lg font-semibold">{title}</D.Title>
              {description ? (
                <D.Description className="mt-1 text-sm text-muted">{description}</D.Description>
              ) : (
                <D.Description className="sr-only">{typeof title === "string" ? title : ""}</D.Description>
              )}
            </div>
            {!hideClose && (
              <D.Close
                aria-label={t("close")}
                className="press -mr-2 -mt-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted [@media(hover:hover)]:hover:bg-primary-soft"
              >
                <X className="size-5" aria-hidden />
              </D.Close>
            )}
          </div>
          {children && <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">{children}</div>}
          {footer && (
            <div className="flex flex-col-reverse gap-2 border-t border-border px-5 py-4 sm:flex-row sm:justify-end [&>*]:min-h-11">
              {footer}
            </div>
          )}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
