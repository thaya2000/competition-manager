"use client";

import { useSheetDesign } from "./sheet-design";
import Link from "next/link";
import { Dots } from "@/components/ui/dots";
import { csrfToken } from "@/lib/api/client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Armchair, Check, ClipboardCheck, DoorOpen, Download, FileText, PenLine, Printer, Ticket } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { InfoHint } from "@/components/ui/info-hint";
import { EmptyState, ErrorState } from "@/components/states";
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

  const comps = options.flatMap((c) => c.competitions.map((comp) => ({ ...comp, category: c.name, seats: comp.rounds.reduce((n, r) => n + r.seats, 0) })));
  const targets: { id: string; label: string; seats: number }[] =
    scope === "category" ? options.map((c) => ({ id: c.id, label: c.name, seats: comps.filter((k) => k.category === c.name).reduce((n, k) => n + k.seats, 0) }))
    : scope === "competition" ? comps.map((c) => ({ id: c.id, label: `${c.name}, ${c.category}`, seats: c.seats }))
    : scope === "round" ? comps.flatMap((c) => c.rounds.map((r) => ({ id: r.id, label: `${c.name}, ${c.category}, ${r.label}`, seats: r.seats })))
    : [];
  // something with people in it is picked from the start, so the preview is never blank
  const chosen = targets.find((o) => o.id === target) ?? targets.find((o) => o.seats > 0) ?? targets[0];
  const id = scope === "all" ? undefined : chosen?.id;
  const people = scope === "all" ? comps.reduce((n, c) => n + c.seats, 0) : (chosen?.seats ?? 0);
  const ready = people > 0;
  const builtInSrc = ready ? buildPrintPath({ kind, scope, id, edition: editionId, locale }) + "&bare=1" : null;
  // an imported design is rendered by the server, the same way as the PDF
  const { data: design, dataUpdatedAt } = useSheetDesign(editionId);
  const designed = !!design?.custom && kind === "marksheets";
  const src = builtInSrc && designed
    ? `/api/print/mark-sheets-html?${new URLSearchParams({ editionId, scope, locale, ...(id ? { id } : {}), v: String(dataUpdatedAt) })}`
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
        body: JSON.stringify({ kind, scope, id, edition: editionId, locale }),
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

  const card = "rounded-[18px] border border-border bg-card shadow-sm";
  const segments = <T extends string>(label: string, values: readonly T[], value: T, pick: (v: T) => void, text: (v: T) => string) => (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-full bg-primary-soft/60 p-1">
      {values.map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => pick(v)}
          className={cn("press min-h-11 flex-1 whitespace-nowrap rounded-full px-2 text-sm font-semibold transition-colors",
            value === v ? "bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-md" : "text-muted [@media(hover:hover)]:hover:text-primary")}>
          {text(v)}
        </button>
      ))}
    </div>
  );
  const step = (n: number, title: string, hint?: string) => (
    <h2 className="mb-2.5 flex items-center gap-2 text-sm font-bold">
      <span aria-hidden className="nums flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs text-primary">{n}</span>
      {title}
      {hint && <InfoHint>{hint}</InfoHint>}
    </h2>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[21rem_1fr] lg:items-start xl:grid-cols-[23rem_1fr]">
      <div className={cn(card, "divide-y divide-border/70")}>
        <section className="p-4">
          {step(1, t("step1"), t(`kinds.${kind}.desc`))}
          <div role="radiogroup" aria-label={t("step1")} className="grid grid-cols-2 gap-2">
            {KINDS.map(({ key, icon: Icon }) => (
              <button key={key} type="button" role="radio" aria-checked={kind === key}
                onClick={() => { setKind(key); setFrameLoading(true); }}
                className={cn("press relative flex min-h-[5.25rem] flex-col items-center justify-center gap-2 rounded-[14px] border p-2 text-center transition-colors",
                  kind === key ? "border-primary bg-primary-soft shadow-sm" : "border-border [@media(hover:hover)]:hover:border-primary/50 [@media(hover:hover)]:hover:bg-primary-soft/40")}>
                <span aria-hidden className={cn("flex size-9 items-center justify-center rounded-full [&>svg]:size-[1.15rem]", kind === key ? "bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-md" : "bg-primary-soft text-primary")}>
                  <Icon />
                </span>
                <span className="text-[13px] font-semibold leading-4">{t(`kinds.${key}.title`)}</span>
                {kind === key && <Check className="absolute right-2 top-2 size-4 text-primary" aria-hidden />}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2.5 p-4 [&>h2]:mb-0">
          {step(2, t("step2"))}
          {segments(t("step2"), SCOPES, scope, pickScope, (v) => t(`scopes.${v}`))}
          {scope !== "all" && (
            <Combobox id="pc-target" aria-label={t(`pick.${scope}`)} placeholder={t("pick.choose")} search={t("pick.search")}
              value={chosen?.id ?? ""} onChange={(v) => { setTarget(v); setFrameLoading(true); }}
              options={targets.map((o) => ({ value: o.id, label: o.label, detail: o.seats ? t("pick.seats", { count: o.seats }) : t("pick.noSeats") }))} />
          )}
        </section>

        <section className="p-4">
          {step(3, t("step3"))}
          {segments(t("step3"), ["en", "ta"] as const, locale, (l) => { setLocale(l); setFrameLoading(true); }, (l) => t(`lang.${l}`))}
        </section>
      </div>

      <section aria-label={t("previewTitle")} className={cn(card, "flex h-[75dvh] min-h-[30rem] min-w-0 flex-col overflow-hidden lg:h-[calc(100dvh-12rem)]")}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3 pl-4">
          <div className="min-w-0 flex-1 basis-40">
            <p className="break-words text-sm font-bold">{t(`kinds.${kind}.title`)}</p>
            <p className="nums break-words text-xs text-muted">
              {scope === "all" ? t("scopes.all") : chosen?.label}
              <span className="ml-2 inline-block rounded-full bg-primary-soft px-2 font-semibold text-primary">{people ? t("pick.seats", { count: people }) : t("pick.noSeats")}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {kind === "marksheets" && design?.canEdit && (
              <Button asChild variant="secondary" size="icon" className="rounded-full">
                <Link href="/setup/mark-sheet" aria-label={t("design.change")} title={t("design.change")}><PenLine aria-hidden /></Link>
              </Button>
            )}
            <Button variant="secondary" className="min-h-11 rounded-full" disabled={!ready} onClick={() => frame.current?.contentWindow?.print()}>
              <Printer aria-hidden />
              {t("browserPrint")}
            </Button>
            <Button className="min-h-11 rounded-full" onClick={download} disabled={!ready} loading={busy}>
              {!busy && <Download aria-hidden />}
              {busy ? t("downloading") : t("download")}
            </Button>
            <InfoHint>{t("browserPrintHint")}</InfoHint>
          </div>
        </div>
        {error && <div className="p-3"><ErrorState title={t("errors.pdfFailed")} description={error === t("errors.pdfFailed") ? undefined : error} /></div>}
        <div className="relative min-h-0 flex-1 bg-background">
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
            <div className="flex h-full items-center justify-center p-4">
              <EmptyState icon={<Armchair />} title={t("unseated.title")} description={t("unseated.desc")}
                actions={<Button asChild><Link href="/competition/seating">{t("unseated.action")}</Link></Button>} />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
