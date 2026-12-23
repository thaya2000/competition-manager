"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";

/** One picture of an edition: preview, choose, remove. A removed picture is sent as `removeName`. */
export function ImageField({ name, removeName, label, hint, alt, current, error, round }: {
  name: string; removeName: string; label: string; hint: string; alt: string; current: string | null; error?: string; round?: boolean;
}) {
  const t = useTranslations("setup.basics");
  const [preview, setPreview] = useState<string | null>(current);
  const [removed, setRemoved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium">{label} <InfoHint>{hint}</InfoHint></p>
      {removed && <input type="hidden" name={removeName} value="1" />}
      <div className="flex items-center gap-4">
        <div className={cn("flex size-16 shrink-0 items-center justify-center overflow-hidden border border-dashed border-border bg-primary-soft text-muted", round ? "rounded-full" : "rounded-[12px]")}>
          {preview && !removed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt={alt} className="size-full object-contain" />
          ) : (
            <ImagePlus className="size-6" aria-hidden />
          )}
        </div>
        <div className="min-w-0 space-y-2">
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
              }
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>{t("chooseLogo")}</Button>
            {preview && !removed && (
              <Button type="button" variant="ghost" onClick={() => { setRemoved(true); if (fileRef.current) fileRef.current.value = ""; }}>
                <X /> {t("removeLogo")}
              </Button>
            )}
          </div>
          {error && <p className="text-xs text-danger" role="alert">{error}</p>}
        </div>
      </div>
    </div>
  );
}
