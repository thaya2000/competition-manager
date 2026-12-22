"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useMemorialEdition } from "./memorial";

const SIZE = 128;

/** The picture in a gold ring. A memorial portrait is cut close to the face, so it still reads at tab size. */
function draw(img: HTMLImageElement, portrait: boolean): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d")!;
  const side = Math.min(img.naturalWidth, img.naturalHeight) * (portrait ? 0.62 : 1);
  g.beginPath();
  g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 4, 0, Math.PI * 2);
  g.save();
  g.clip();
  g.drawImage(img, (img.naturalWidth - side) / 2, portrait ? img.naturalHeight * 0.02 : (img.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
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
  const logo = edition?.logoUrl;
  const portrait = !!edition?.memorialText;
  useEffect(() => {
    if (!logo) return;
    const img = new Image();
    img.onload = () => {
      const url = draw(img, portrait);
      for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]')) {
        link.href = url;
        link.type = "image/png";
      }
    };
    img.src = logo;
    return () => { img.onload = null; };
  }, [logo, portrait, pathname]);
  return null;
}
