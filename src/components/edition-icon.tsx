"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useMemorialEdition } from "./memorial";

const SIZE = 128;

/** How much of a picture's width to keep, and how far down to start: closer in reads better at tab size. */
const CUT = { logo: { keep: 1, top: null }, portrait: { keep: 0.62, top: 0.02 }, avatar: { keep: 0.86, top: 0.02 } } as const;

/** The picture in a gold ring. */
function draw(img: HTMLImageElement, kind: keyof typeof CUT): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d")!;
  // Whole-picture drawing with an offset, so an SVG without its own size is cut the same way.
  const w = img.naturalWidth || SIZE;
  const h = img.naturalHeight || SIZE;
  const side = Math.min(w, h) * CUT[kind].keep;
  const top = CUT[kind].top === null ? (h - side) / 2 : h * CUT[kind].top;
  const k = SIZE / side;
  g.beginPath();
  g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 4, 0, Math.PI * 2);
  g.save();
  g.clip();
  g.drawImage(img, -((w - side) / 2) * k, -top * k, w * k, h * k);
  g.restore();
  g.lineWidth = 7;
  g.strokeStyle = "#e0b257";
  g.stroke();
  return canvas.toDataURL("image/png");
}

/** Uses the current edition's picture as the website icon. The built-in icon stays when there is none. */
export function EditionIcon() {
  const { data: edition } = useMemorialEdition();
  const pathname = usePathname(); // page changes can put the built-in links back
  const picture = edition?.avatarUrl ?? edition?.logoUrl;
  const kind = edition?.avatarUrl ? "avatar" : edition?.memorialText ? "portrait" : "logo";
  useEffect(() => {
    if (!picture) return;
    const img = new Image();
    img.onload = () => {
      const url = draw(img, kind);
      for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]')) {
        link.href = url;
        link.type = "image/png";
      }
    };
    img.src = picture;
    return () => { img.onload = null; };
  }, [picture, kind, pathname]);
  return null;
}
