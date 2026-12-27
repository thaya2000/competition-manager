"use client";

import { useEffect, useRef, useState } from "react";
import { pagePx, type PageSpec } from "./document";

/** Scaled, script-less iframe showing one rendered certificate document. */
/** `fit` is the height there is room for: the page then shrinks to fit it whole. */
export function CertificatePreview({ srcDoc, spec, title, fit }: { srcDoc: string; spec: PageSpec; title: string; fit?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const { w, h } = pagePx(spec);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / w));
    ro.observe(el);
    setScale(el.clientWidth / w);
    return () => ro.disconnect();
  }, [w]);

  return (
    <div ref={box} className="relative mx-auto w-full overflow-hidden rounded-[12px] border border-border bg-white shadow-sm" style={{ height: h * scale, maxWidth: fit && `max(18rem, calc(${fit} * ${w / h}))` }}>
      <iframe title={title} sandbox="" srcDoc={srcDoc} tabIndex={-1} style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0 }} />
    </div>
  );
}
