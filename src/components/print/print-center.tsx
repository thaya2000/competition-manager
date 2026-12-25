"use client";

import { useSheetDesign } from "./sheet-design";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { Dots } from "@/components/ui/dots";
import { csrfToken } from "@/lib/api/client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardCheck, DoorOpen, Download, FileText, Printer, Ticket } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, Field } from "@/components/ui/input";
import { ErrorState } from "@/components/states";
import { buildPrintPath, type PrintKind, type PrintScope } from "@/lib/pdf/params";
import { cn } from "@/lib/utils";

export type PrintOptions = {
  id: string;
  name: string;
  competitions: { id: string; name: string; rounds: { id: string; label: string; seats: number }[] }[];
}[];

const KINDS: { key: PrintKind; icon: typeof FileText }[] = [
  { key: "marksheets", icon: FileText },
  { key: "attendance", icon: ClipboardCheck },
  { key: "doors", icon: DoorOpen },
  { key: "slips", icon: Ticket },
];
const SCOPES: PrintScope[] = ["round", "competition", "category", "all"];

export function PrintCenter({ editionId, options, defaultLocale }: { editionId: string; options: PrintOptions; defaultLocale: "en" | "ta" }) {
  const t = useTranslations("print");
  const [kind, setKind] = useState<PrintKind>("marksheets");
  const [scope, setScope] = useState<PrintScope>("round");
  const [target, setTarget] = useState("");
  const [locale, setLocale] = useState<"en" | "ta">(defaultLocale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frameLoading, setFrameLoading] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);

  const comps = options.flatMap((c) => c.competitions.map((comp) => ({ ...comp, category: c.name })));
  const rounds = comps.flatMap((c) => c.rounds.map((r) => ({ ...r, label: `${c.category}, ${c.name}, ${r.label}` })));
  const ready = scope === "all" || !!target;
  const builtInSrc = ready ? buildPrintPath({ kind, scope, id: scope === "all" ? undefined : target, edition: editionId, locale }) + "&bare=1" : null;
  // an imported design is rendered by the server, the same way as the PDF
  const { data: design, dataUpdatedAt } = useSheetDesign(editionId);
  const designed = !!design?.custom && kind === "marksheets";
  const src = builtInSrc && designed
    ? `/api/print/mark-sheets-html?${new URLSearchParams({ editionId, scope, locale, ...(scope === "all" ? {} : { id: target }), v: String(dataUpdatedAt) })}`
    : builtInSrc;

  function pickScope(s: PrintScope) {
    setScope(s);
    setTarget("");
    setFrameLoading(true);
  }

  async function download() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": await csrfToken() },
        body: JSON.stringify({ kind, scope, id: scope === "all" ? undefined : target, edition: editionId, locale }),
      });
      if (!res.ok) {
        const key = ((await res.json().catch(() => ({}))) as { error?: string }).error;
        throw new Error(key === "forbidden" ? t("errors.forbidden") : key === "badRequest" ? t("errors.badRequest") : t("errors.pdfFailed"));
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `${kind}-${scope}-${locale}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success(t("downloaded"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("errors.pdfFailed"));
    } finally {
      setBusy(false);
    }
  }

  const targetOptions =
    scope === "category" ? options.map((c) => ({ id: c.id, label: c.name }))
    : scope === "competition" ? comps.map((c) => ({ id: c.id, label: `${c.category}, ${c.name}` }))
    : scope === "round" ? rounds.map((r) => ({ id: r.id, label: `${r.label} (${r.seats ? t("pick.seats", { count: r.seats }) : t("pick.noSeats")})` }))
    : [];

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <div className="space-y-6">
        <section aria-labelledby="pc-kind">
          <h2 id="pc-kind" className="mb-2 text-sm font-semibold">{t("step1")}</h2>
          <div role="radiogroup" aria-labelledby="pc-kind" className="grid gap-2">
            {KINDS.map(({ key, icon: Icon }) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={kind === key}
                onClick={() => { setKind(key); setFrameLoading(true); }}
                className={cn(
                  "press flex min-h-11 items-start gap-3 rounded-[12px] border bg-card p-3 text-left shadow-sm",
                  kind === key ? "border-primary bg-primary-soft" : "border-border [@media(hover:hover)]:hover:border-primary/50",
                )}
              >
                <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{t(`kinds.${key}.title`)}</span>
                  <span className="block text-xs text-muted">{t(`kinds.${key}.desc`)}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section aria-labelledby="pc-scope" className="space-y-3">
          <h2 id="pc-scope" className="text-sm font-semibold">{t("step2")}</h2>
          <div role="radiogroup" aria-labelledby="pc-scope" className="grid grid-cols-2 gap-2">
            {SCOPES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={scope === s}
                onClick={() => pickScope(s)}
                className={cn(
                  "press min-h-11 rounded-[8px] border px-3 text-sm font-medium",
                  scope === s ? "border-primary bg-primary-soft text-primary" : "border-border bg-card [@media(hover:hover)]:hover:bg-primary-soft",
                )}
              >
                {t(`scopes.${s}`)}
              </button>
            ))}
          </div>
          {scope !== "all" && (
            <Field label={t(`pick.${scope}`)} htmlFor="pc-target">
              <Select id="pc-target" className="h-11" value={target} onChange={(e) => { setTarget(e.target.value); setFrameLoading(true); }}>
                <option value="">{t("pick.choose")}</option>
                {targetOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </Select>
            </Field>
          )}
        </section>

        <section aria-labelledby="pc-lang">
          <h2 id="pc-lang" className="mb-2 text-sm font-semibold">{t("step3")}</h2>
          <div role="radiogroup" aria-labelledby="pc-lang" className="grid grid-cols-2 gap-2">
            {(["en", "ta"] as const).map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={locale === l}
                lang={l}
                onClick={() => { setLocale(l); setFrameLoading(true); }}
                className={cn(
                  "press min-h-11 rounded-[8px] border px-3 text-sm font-medium",
                  locale === l ? "border-primary bg-primary-soft text-primary" : "border-border bg-card [@media(hover:hover)]:hover:bg-primary-soft",
                )}
              >
                {t(`lang.${l}`)}
              </button>
            ))}
          </div>
        </section>

        {kind === "marksheets" && design?.canEdit && (
          <Button asChild variant="secondary" size="lg" className="w-full"><Link href="/setup/mark-sheet"><PenLine aria-hidden />{t("design.change")}</Link></Button>
        )}

        <div className="space-y-2">
          <Button size="lg" className="w-full" onClick={download} disabled={!ready} loading={busy}>
            {!busy && <Download aria-hidden />}
            {busy ? t("downloading") : t("download")}
          </Button>
          <Button variant="secondary" size="lg" className="w-full" disabled={!ready} onClick={() => frame.current?.contentWindow?.print()}>
            <Printer aria-hidden />
            {t("browserPrint")}
          </Button>
          <p className="text-xs text-muted">{t("browserPrintHint")}</p>
        </div>
        {error && <ErrorState title={t("errors.pdfFailed")} description={error === t("errors.pdfFailed") ? undefined : error} />}
        <p className="rounded-[12px] bg-primary-soft p-3 text-sm text-primary">{t("next")}</p>
      </div>

      <section aria-label={t("previewTitle")} className="min-w-0">
        <div className="relative h-[70dvh] min-h-[28rem] overflow-hidden rounded-[12px] border border-border bg-card shadow-sm lg:h-[calc(100dvh-12rem)]">
          {src ? (
            <>
              {frameLoading && (
                <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-card text-sm text-muted" role="status">
                  <Dots /> {t("previewLoading")}
                </div>
              )}
              <iframe key={src} ref={frame} src={src} sandbox={designed ? "allow-same-origin allow-modals" : undefined} title={t("previewTitle")} onLoad={() => setFrameLoading(false)} className="size-full border-0" />
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-muted">
              <FileText className="size-8" aria-hidden />
              <p className="max-w-xs text-sm">{t("previewHint")}</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
