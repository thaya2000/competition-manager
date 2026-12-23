"use client";

import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { DialogOverlay } from "./dialog";
import "./overlay.css";

type Side = "right" | "left" | "bottom";

const place: Record<Side, string> = {
  bottom: "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-[20px] border-t",
  right: "inset-y-0 right-0 h-dvh w-full max-w-md border-l sm:rounded-l-[20px]",
  left: "inset-y-0 left-0 h-dvh w-full max-w-md border-r sm:rounded-r-[20px]",
};

/**
 * USAGE:
 *   <Sheet open={o} onOpenChange={setO} side="bottom" title="..." footer={...}>body</Sheet>
 * side: "right" | "left" | "bottom" (use bottom on phones). Drag the header/handle to dismiss; release velocity
 * decides between dismiss and spring-back (momentum projection, rubber-band past the resting edge).
 * Use `responsive` to render as a bottom sheet below 640px and a right drawer above.
 */
export function Sheet({
  open, onOpenChange, trigger, title, description, children, footer, side = "right", responsive, className,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  side?: Side;
  responsive?: boolean;
  className?: string;
}) {
  const t = useTranslations("ui");
  const isPhone = useIsPhone();
  const effective: Side = responsive ? (isPhone ? "bottom" : side === "bottom" ? "right" : side) : side;
  const ref = React.useRef<HTMLDivElement>(null);
  const [released, setReleased] = React.useState(false);
  const drag = React.useRef<{ start: number; last: number; lastT: number; v: number; d: number } | null>(null);
  const axisX = effective !== "bottom";
  const sign = effective === "left" ? -1 : 1; // positive = toward dismissal

  const change = (o: boolean) => {
    if (o) setReleased(false);
    onOpenChange?.(o);
  };

  const pos = (e: React.PointerEvent) => (axisX ? e.clientX : e.clientY) * sign;

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { start: pos(e), last: pos(e), lastT: e.timeStamp, v: 0, d: 0 };
    if (ref.current) ref.current.style.transition = "none";
  };
  const move = (e: React.PointerEvent) => {
    const s = drag.current;
    if (!s || !ref.current) return;
    const p = pos(e);
    let d = p - s.start;
    if (d < 0) d = d * 0.15; // rubber-band against the resting edge
    const dt = Math.max(1, e.timeStamp - s.lastT);
    s.v = 0.8 * s.v + 0.2 * ((p - s.last) / dt); // px/ms, smoothed
    s.last = p;
    s.lastT = e.timeStamp;
    s.d = d;
    ref.current.style.transform = `translate${axisX ? "X" : "Y"}(${d * sign}px)`;
  };
  const up = () => {
    const s = drag.current;
    const el = ref.current;
    drag.current = null;
    if (!s || !el) return;
    const size = axisX ? el.offsetWidth : el.offsetHeight;
    const projected = s.d + s.v * 250; // where it would land with momentum
    if (projected > size * 0.5 || s.v > 0.6) {
      setReleased(true);
      el.style.transition = "transform 240ms cubic-bezier(0.32, 0.72, 0, 1)";
      el.style.transform = `translate${axisX ? "X" : "Y"}(${size * sign}px)`;
      window.setTimeout(() => change(false), 200);
    } else {
      // spring back with a slight overshoot
      el.style.transition = "transform 480ms cubic-bezier(0.34, 1.4, 0.64, 1)";
      el.style.transform = "";
    }
  };

  return (
    <D.Root open={open} onOpenChange={change}>
      {trigger && <D.Trigger asChild>{trigger}</D.Trigger>}
      <D.Portal>
        <DialogOverlay />
        <D.Content
          ref={ref}
          data-side={effective}
          data-released={released}
          className={cn(
            "ov-sheet fixed z-50 flex flex-col border-border bg-card shadow-[var(--shadow-lg)]",
            place[effective],
            className,
          )}
        >
          <div
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            className="touch-none select-none"
          >
            {effective === "bottom" && (
              <div className="flex justify-center pt-2" aria-hidden title={t("dragHandle")}>
                <span className="h-1.5 w-10 rounded-full bg-border" />
              </div>
            )}
            <div className="ov-head flex items-start gap-3 px-5 pb-3 pt-3">
              <div className="min-w-0 flex-1">
                <D.Title className="text-lg font-semibold">{title}</D.Title>
                {description ? (
                  <D.Description className="mt-1 text-sm text-muted">{description}</D.Description>
                ) : (
                  <D.Description className="sr-only">{typeof title === "string" ? title : ""}</D.Description>
                )}
              </div>
              <D.Close
                aria-label={t("close")}
                className="press -mr-2 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-full text-muted [@media(hover:hover)]:hover:bg-primary-soft"
              >
                <X className="size-5" aria-hidden />
              </D.Close>
            </div>
          </div>
          {children && <div className="ov-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>}
          {footer && (
            <div className="ov-foot pb-safe flex flex-col-reverse gap-2 border-t border-border px-5 pt-4 sm:flex-row sm:justify-end [&>*]:min-h-11">
              {footer}
            </div>
          )}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function useIsPhone() {
  const [phone, setPhone] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const f = () => setPhone(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return phone;
}
