"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "./haptics";

const IGNORE = "input,textarea,select,button,[data-no-swipe]";
const OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const SPRING = "cubic-bezier(0.34, 1.45, 0.5, 1)";

/** Diminishing-returns drag past the edge, like iOS scroll views. */
function rubber(dx: number, w: number) {
  const a = Math.abs(dx);
  return Math.sign(dx) * (1 - 1 / ((a * 0.55) / w + 1)) * w;
}

type Drag = { id: number; x0: number; y0: number; base: number; active: boolean; samples: { x: number; t: number }[] };

/**
 * Renders only the current page and swipes between indexes. Velocity-based release,
 * rubber-banding at the ends, interruptible mid-flight, instant when reduced motion is on.
 */
export function SwipePager({
  index,
  count,
  onIndexChange,
  disabled,
  children,
}: {
  index: number;
  count: number;
  onIndexChange: (next: number) => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const anim = useRef<Animation | null>(null);
  const prevIndex = useRef(index);
  const swiped = useRef(false);
  const width = () => outer.current?.clientWidth || 360;

  const currentX = () => {
    const tr = el.current ? getComputedStyle(el.current).transform : "none";
    return tr && tr !== "none" ? new DOMMatrixReadOnly(tr).m41 : 0;
  };
  const stopAnim = () => {
    if (anim.current) {
      const x = currentX();
      anim.current.cancel();
      anim.current = null;
      if (el.current) el.current.style.transform = x ? `translateX(${x}px)` : "";
    }
  };
  const run = (from: number, to: number, duration: number, easing: string, done?: () => void) => {
    const node = el.current;
    if (!node) return;
    if (prefersReducedMotion()) {
      node.style.transform = to ? `translateX(${to}px)` : "";
      done?.();
      return;
    }
    node.style.transform = to ? `translateX(${to}px)` : "";
    const a = node.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration, easing });
    anim.current = a;
    a.onfinish = () => {
      if (anim.current === a) anim.current = null;
      done?.();
    };
  };

  // Entering animation after the index changed (by swipe or by buttons/keys).
  useLayoutEffect(() => {
    if (prevIndex.current === index) return;
    const dir = Math.sign(index - prevIndex.current) || 1;
    prevIndex.current = index;
    const node = el.current;
    if (!node) return;
    node.scrollTop = 0;
    anim.current?.cancel();
    node.style.transform = "";
    if (prefersReducedMotion()) return;
    const full = swiped.current;
    swiped.current = false;
    const from = full ? dir * width() : dir * 36;
    const a = node.animate(
      [
        { transform: `translateX(${from}px)`, opacity: full ? 1 : 0 },
        { transform: "translateX(0)", opacity: 1 },
      ],
      { duration: full ? 320 : 240, easing: OUT },
    );
    anim.current = a;
    a.onfinish = () => {
      if (anim.current === a) anim.current = null;
    };
  }, [index]);

  useEffect(() => () => anim.current?.cancel(), []);

  function onDown(e: React.PointerEvent) {
    if (disabled || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    if ((e.target as HTMLElement).closest(IGNORE)) return;
    const wasMoving = !!anim.current;
    stopAnim();
    drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, base: wasMoving ? currentX() : 0, active: false, samples: [{ x: e.clientX, t: e.timeStamp }] };
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.active) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        drag.current = null; // vertical scroll wins
        return;
      }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      d.active = true;
      outer.current?.setPointerCapture(e.pointerId);
    }
    d.samples.push({ x: e.clientX, t: e.timeStamp });
    if (d.samples.length > 6) d.samples.shift();
    const raw = d.base + dx;
    const atEdge = (raw > 0 && index === 0) || (raw < 0 && index === count - 1);
    if (el.current) el.current.style.transform = `translateX(${atEdge ? rubber(raw, width()) : raw}px)`;
  }

  function release(e: React.PointerEvent, cancelled: boolean) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.active) return;
    const w = width();
    const raw = d.base + (e.clientX - d.x0);
    const first = d.samples.find((s) => e.timeStamp - s.t < 120) ?? d.samples[0];
    const last = d.samples[d.samples.length - 1];
    const v = last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0; // px/ms
    const projected = raw + v * 200;
    const dir = cancelled ? 0 : projected < -Math.max(w * 0.3, 70) ? 1 : projected > Math.max(w * 0.3, 70) ? -1 : 0;
    const target = index + dir;
    const shown = (raw > 0 && index === 0) || (raw < 0 && index === count - 1) ? rubber(raw, w) : raw;
    if (dir !== 0 && target >= 0 && target < count) {
      const dur = Math.min(300, Math.max(130, (w - Math.abs(shown)) / Math.max(Math.abs(v), 0.6)));
      run(shown, -dir * w, dur, OUT, () => {
        swiped.current = true;
        onIndexChange(target);
      });
    } else {
      run(shown, 0, 420, SPRING);
    }
  }

  return (
    <div
      ref={outer}
      className="relative min-h-0 flex-1 overflow-hidden"
      style={{ touchAction: "pan-y" }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={(e) => release(e, false)}
      onPointerCancel={(e) => release(e, true)}
    >
      <div ref={el} className="h-full overflow-y-auto overscroll-contain will-change-transform" style={{ touchAction: "pan-y" }}>
        {children}
      </div>
    </div>
  );
}
