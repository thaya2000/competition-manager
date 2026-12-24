"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, Move, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";
import { PictureEditor, type Source } from "./picture-editor";

/** One picture of an edition: preview, choose, move and zoom, remove. A removed picture is sent as `removeName`. */
export function ImageField({ name, removeName, label, hint, alt, current, error, round, circle, copy }: {
  name: string; removeName: string; label: string; hint: string; alt: string; current: string | null; error?: string; round?: boolean; circle?: boolean;
  /** A stored picture to start with: it is uploaded again with the form, so the new record owns its own file. */
  copy?: string | null;
}) {
  const t = useTranslations("setup.basics");
  const [preview, setPreview] = useState<string | null>(current);
  const [removed, setRemoved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [editing, setEditing] = useState(false);
  const [isSvg, setSvg] = useState(!!current?.endsWith(".svg"));

  useEffect(() => {
    if (!copy) return;
    let gone = false;
    void fetch(copy).then(async (r) => {
      if (!r.ok || gone || !fileRef.current) return;
      const blob = await r.blob();
      const list = new DataTransfer();
      list.items.add(new File([blob], `${name}.${blob.type.split("/")[1]?.split("+")[0] ?? "img"}`, { type: blob.type }));
      fileRef.current.files = list.files;
      setPreview(URL.createObjectURL(blob));
      setSvg(blob.type === "image/svg+xml");
    });
    return () => { gone = true; };
  }, [copy, name]);

  /** Opens the editor; the file is only replaced once the picture is moved or zoomed. */
  const edit = async (blob: Blob) => {
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    await img.decode();
    setSource({ img, type: blob.type, name });
    setEditing(true);
  };
  return (
    <div className="flex flex-col rounded-[16px] border border-border bg-[color-mix(in_oklab,var(--muted-foreground)_5%,transparent)] p-3">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-medium">{label} <InfoHint>{hint}</InfoHint></p>
      {removed && <input type="hidden" name={removeName} value="1" />}
      <div className="flex flex-1 flex-col items-center gap-3">
        <div className={cn("flex size-24 shrink-0 items-center justify-center overflow-hidden border bg-card text-muted shadow-[var(--shadow-lg)]", preview && !removed ? "border-border" : "border-dashed border-border", round || circle ? "rounded-full" : "rounded-[20px]")}>
          {preview && !removed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt={alt} className={cn("size-full", circle ? "object-cover object-top" : "object-contain")} />
          ) : (
            <ImagePlus className="size-6" aria-hidden />
          )}
        </div>
        <div className="w-full space-y-1">
          <input
            ref={fileRef}
            id={name}
            name={name}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="sr-only"
            tabIndex={-1}
            aria-label={label}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setPreview(URL.createObjectURL(f));
                setRemoved(false);
                setSvg(f.type === "image/svg+xml");
                setEditing(false);
                setSource(null);
                if (f.type !== "image/svg+xml") void edit(f);
              }
            }}
          />
          <div className="flex flex-wrap justify-center gap-x-1">
            <span className="flex w-full justify-center"><Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>{t("chooseLogo")}</Button></span>
            {preview && !removed && !editing && !isSvg && (
              <Button type="button" variant="ghost" className="px-2" onClick={() => {
                if (source) setEditing(true);
                else void fetch(preview).then((r) => r.blob()).then(edit);
              }}>
                <Move /> {t("adjust")}
              </Button>
            )}
            {preview && !removed && (
              <Button type="button" variant="ghost" className="px-2" onClick={() => { setRemoved(true); setEditing(false); setSource(null); if (fileRef.current) fileRef.current.value = ""; }}>
                <X /> {t("removeLogo")}
              </Button>
            )}
          </div>
          {error && <p className="text-center text-xs text-danger" role="alert">{error}</p>}
        </div>
      </div>
      {editing && source && (
        <PictureEditor
          source={source}
          circle={circle}
          onClose={() => setEditing(false)}
          onChange={(file) => {
            const list = new DataTransfer();
            list.items.add(file);
            if (fileRef.current) fileRef.current.files = list.files;
            setPreview(URL.createObjectURL(file));
          }}
        />
      )}
    </div>
  );
}
