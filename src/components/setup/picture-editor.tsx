"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { MAX_ZOOM, clamp, drawn, initial, minZoom, zoomTo, type Placement } from "@/domain/crop";
import { cn } from "@/lib/utils";

const OUTPUT = 640; // saved side in pixels: stays under the upload limit even as PNG

export type Source = { img: HTMLImageElement; type: string; name: string };

/** The part inside the frame, as a new square file. */
function render({ img, type, name }: Source, p: Placement): Promise<File | null> {
  const size = { w: img.naturalWidth, h: img.naturalHeight };
  const d = drawn(size, p.zoom);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = OUTPUT;
  const c = canvas.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.drawImage(img, p.x * OUTPUT, p.y * OUTPUT, d.w * OUTPUT, d.h * OUTPUT);
  const png = type !== "image/jpeg" || Math.min(d.w, d.h) < 0.999; // empty edges must stay see-through
  const mime = png ? "image/png" : "image/jpeg";
  return new Promise((done) => canvas.toBlob((b) => done(b && new File([b], `${name}.${png ? "png" : "jpg"}`, { type: mime })), mime, 0.92));
}

/** Drag to move, slide to zoom. Calls `onChange` with the new file after each change. */
export function PictureEditor({ source, circle, onChange, onClose }: {
  source: Source; circle?: boolean; onChange: (file: File) => void; onClose: () => void;
}) {
  const t = useTranslations("setup.basics");
  const size = { w: source.img.naturalWidth, h: source.img.naturalHeight };
  const [p, setP] = useState(() => initial(size));
  const latest = useRef(p);
  const last = useRef<{ x: number; y: number } | null>(null);
  const d = drawn(size, p.zoom);

  const place = (next: Placement) => { latest.current = next; setP(next); };
  const move = (dx: number, dy: number) => place(clamp(size, { ...latest.current, x: latest.current.x + dx, y: latest.current.y + dy }));
  const commit = () => { void render(source, latest.current).then((f) => f && onChange(f)); };
  const release = () => { if (last.current) { last.current = null; commit(); } };

  return (
    <div className="mt-3 space-y-2">
      <div
        role="application"
        tabIndex={0}
        aria-label={t("adjust")}
        className="relative mx-auto aspect-square w-full max-w-60 cursor-grab touch-none select-none overflow-hidden rounded-[12px] bg-primary-soft active:cursor-grabbing"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = { x: e.clientX, y: e.clientY }; }}
        onPointerMove={(e) => {
          if (!last.current) return;
          const side = e.currentTarget.clientWidth;
          move((e.clientX - last.current.x) / side, (e.clientY - last.current.y) / side);
          last.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={(e) => {
          const step = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
          if (!step) return;
          e.preventDefault();
          move(step[0], step[1]);
          commit();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={source.img.src} alt="" draggable={false} className="pointer-events-none absolute max-w-none"
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${d.w * 100}%`, height: `${d.h * 100}%` }} />
        <div aria-hidden className={cn("pointer-events-none absolute inset-0 border-2 border-white/90", circle ? "rounded-full shadow-[0_0_0_999px_rgb(0_0_0/0.45)]" : "rounded-[12px]")} />
      </div>
      <label className="flex items-center gap-3 text-sm">
        {t("zoom")}
        <input type="range" className="h-11 min-w-0 flex-1 accent-primary" min={minZoom(size)} max={MAX_ZOOM} step={0.01} value={p.zoom}
          onChange={(e) => { place(zoomTo(size, latest.current, Number(e.target.value))); commit(); }} />
      </label>
      <p className="text-xs text-muted">{t(circle ? "adjustCircleHint" : "adjustSquareHint")}</p>
      <div className="flex justify-end">
        <Button type="button" variant="secondary" onClick={onClose}>{t("done")}</Button>
      </div>
    </div>
  );
}
