"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Award, CheckCircle2, Download, FileSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { InfoHint } from "@/components/ui/info-hint";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/states";
import { cn } from "@/lib/utils";
import { generateChunk, planGeneration, previewGeneration } from "@/lib/api/certificates";
import { CertificatePreview } from "./certificate-preview";

type Opt = { id: string; label: string };
export type ScopeOptions = { categories: (Opt & { competitions: Opt[] })[]; includeAbsent: boolean };

type Kind = "WINNER" | "PARTICIPATION";
type Language = "entry" | "en" | "ta";
type ScopeType = "all" | "category" | "competition";

type Preview =
  | { state: "idle" | "loading" | "error" }
  | { state: "ready"; total: number; document: string | null; spec: { pageSize: string; orientation: string }; name: string | null; missingTemplate: boolean };

export function GeneratePanel({ options }: { options: ScopeOptions }) {
  const t = useTranslations("certificates.generate");
  const tk = useTranslations("certificates");
  const [kind, setKind] = useState<Kind>("WINNER");
  const [language, setLanguage] = useState<Language>("entry");
  const [scopeType, setScopeType] = useState<ScopeType>("all");
  const [categoryId, setCategoryId] = useState(options.categories[0]?.id ?? "");
  const [competitionId, setCompetitionId] = useState("");
  const [onlyUnprinted, setOnlyUnprinted] = useState(true);
  const [label, setLabel] = useState("");
  const [preview, setPreview] = useState<Preview>({ state: "idle" });
  const [run, setRun] = useState<{ done: number; total: number; part: number; parts: number } | null>(null);
  const [result, setResult] = useState<{ count: number; batches: number; ids: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const allCompetitions = useMemo(() => options.categories.flatMap((c) => c.competitions.map((x) => ({ id: x.id, label: `${c.label}, ${x.label}` }))), [options.categories]);
  const effectiveCompetition = competitionId || allCompetitions[0]?.id || "";

  const scope = useMemo(
    () =>
      scopeType === "all" ? ({ type: "all" } as const) : scopeType === "category" ? ({ type: "category", id: categoryId } as const) : ({ type: "competition", id: effectiveCompetition } as const),
    [scopeType, categoryId, effectiveCompetition],
  );
  const scopeReady = scope.type === "all" || !!scope.id;

  useEffect(() => {
    if (!scopeReady) return;
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      setPreview({ state: "loading" });
      try {
        const r = await previewGeneration({ kind, language, scope, onlyUnprinted });
        if (mine !== seq.current) return;
        if (!r.ok) return setPreview({ state: "error" });
        setPreview({ state: "ready", total: r.total, document: r.document, spec: r.spec ?? { pageSize: "A4", orientation: "landscape" }, name: r.name, missingTemplate: r.missingTemplate });
      } catch {
        if (mine === seq.current) setPreview({ state: "error" });
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [kind, language, scope, onlyUnprinted, scopeReady]);

  const total = preview.state === "ready" ? preview.total : 0;
  const busy = run !== null;

  async function generate() {
    setError(null);
    setResult(null);
    try {
      const plan = await planGeneration({ kind, language, scope, onlyUnprinted });
      if (!plan.ok) return setError(t(`errors.${plan.error}` as never));
      const chunks: string[][] = [];
      for (let i = 0; i < plan.ids.length; i += plan.batchSize) chunks.push(plan.ids.slice(i, i + plan.batchSize));
      let done = 0;
      const batchIds: string[] = [];
      for (let i = 0; i < chunks.length; i++) {
        setRun({ done, total: plan.ids.length, part: i + 1, parts: chunks.length });
        const r = await generateChunk({ kind, language, scope, onlyUnprinted, participationIds: chunks[i], label: label.trim(), part: i + 1, parts: chunks.length });
        if (!r.ok) {
          setError(t(`errors.${r.error}` as never));
          return;
        }
        done += r.count;
        batchIds.push(r.batchId);
      }
      setResult({ count: done, batches: chunks.length, ids: batchIds });
    } catch {
      setError(t("failed"));
    } finally {
      setRun(null);
    }
  }

  const hint = kind === "WINNER" ? t("winnerHint") : options.includeAbsent ? t("participationAbsentHint") : t("participationHint");
  const card = "rounded-[18px] border border-border bg-card shadow-sm";
  const segments = <T extends string>(name: string, values: readonly T[], value: T, pick: (v: T) => void, text: (v: T) => string) => (
    <div role="radiogroup" aria-label={name} className="flex gap-1 rounded-full bg-primary-soft/60 p-1">
      {values.map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => pick(v)}
          className={cn("press min-h-11 flex-1 rounded-full px-2 text-sm font-semibold leading-tight transition-colors",
            value === v ? "bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-md" : "text-muted [@media(hover:hover)]:hover:text-primary")}>
          {text(v)}
        </button>
      ))}
    </div>
  );
  const step = (n: number, title: string, bulb?: string) => (
    <h2 className="mb-2 flex items-center gap-2 text-sm font-bold">
      <span aria-hidden className="nums flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs text-primary">{n}</span>
      {title}
      {bulb && <InfoHint>{bulb}</InfoHint>}
    </h2>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[21rem_minmax(0,1fr)] lg:items-start xl:grid-cols-[23rem_minmax(0,1fr)]">
      <div className={cn(card, "divide-y divide-border/70")}>
        <section className="p-3">
          {step(1, t("kind"), hint)}
          {segments(t("kind"), ["WINNER", "PARTICIPATION"] as const, kind, setKind, (k) => tk(`kind.${k}`))}
        </section>

        <section className="space-y-2 p-3 [&>h2]:mb-0">
          {step(2, t("scope"))}
          {segments(t("scope"), ["all", "category", "competition"] as const, scopeType, setScopeType, (v) => t(`short.${v}`))}
          {scopeType === "category" && (
            <Combobox id="cert-cat" aria-label={t("pickCategory")} placeholder={t("pickCategory")} search={t("search")} value={categoryId} onChange={setCategoryId}
              options={options.categories.map((c) => ({ value: c.id, label: c.label }))} />
          )}
          {scopeType === "competition" && (
            <Combobox id="cert-comp" aria-label={t("pickCompetition")} placeholder={t("pickCompetition")} search={t("search")} value={effectiveCompetition} onChange={setCompetitionId}
              options={allCompetitions.map((c) => ({ value: c.id, label: c.label }))} />
          )}
        </section>

        <section className="p-3">
          {step(3, t("language"), t("langEntry"))}
          {segments(t("language"), ["entry", "en", "ta"] as const, language, setLanguage, (v) => t(`short.lang_${v}`))}
        </section>

        <section className="space-y-2 p-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={onlyUnprinted} onChange={(e) => setOnlyUnprinted(e.target.checked)} />
            {t("onlyUnprinted")}
          </label>
          <Input aria-label={t("label")} className="h-11 text-base" value={label} maxLength={80} placeholder={`${t("label")}: ${t("labelPlaceholder")}`} onChange={(e) => setLabel(e.target.value)} />
        </section>
      </div>

      <section aria-label={t("preview")} className={cn(card, "flex min-h-[26rem] min-w-0 flex-col overflow-hidden lg:h-[calc(100dvh-16rem)]")}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-2 pl-4">
          <div className="min-w-0 flex-1 basis-40">
            <p className="break-words text-sm font-bold">{preview.state === "ready" && preview.name ? t("previewFor", { name: preview.name }) : t("preview")}</p>
            <p className="nums text-xs text-muted" aria-live="polite">{preview.state === "ready" ? t("eligible", { count: total }) : " "}</p>
          </div>
          <div className="flex items-center gap-2">
            <InfoHint>{t("batchesNote", { size: 50 })}</InfoHint>
            <Button className="min-h-11 rounded-full" disabled={total === 0 || !scopeReady} loading={busy} onClick={generate}>
              <Award aria-hidden />
              {t("action", { count: total })}
            </Button>
          </div>
        </div>
        {busy && run && (
          <div className="border-b border-border px-4 py-2" role="status">
            <div className="h-2 overflow-hidden rounded-full bg-primary-soft">
              <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.round((run.done / run.total) * 100)}%` }} />
            </div>
            <p className="nums mt-1 text-xs text-muted">{t("running", { part: run.part, parts: run.parts })}, {t("progress", { done: run.done, total: run.total })}</p>
          </div>
        )}
        {error && <p role="alert" className="border-b border-border px-4 py-2 text-sm text-danger">{error}</p>}
        {result && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-success-soft px-4 py-2 text-sm text-success" role="status">
            <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="size-4" aria-hidden />{t("done", { count: result.count, batches: result.batches })}</p>
            <div className="flex flex-wrap gap-2">
              {result.ids.length > 1 && (
                <Button asChild size="sm" className="min-h-11"><a href={`/api/certificates/zip?ids=${result.ids.join(",")}`}><Download aria-hidden />{t("downloadZip")}</a></Button>
              )}
              <Button asChild variant="secondary" size="sm" className="min-h-11"><Link href="/certificates?tab=batches">{t("openBatches")}</Link></Button>
            </div>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto bg-background p-3">
          {preview.state === "ready" && preview.document ? (
            <CertificatePreview srcDoc={preview.document} spec={preview.spec} title={t("preview")} fit="(100dvh - 21.5rem)" />
          ) : preview.state === "ready" && preview.missingTemplate ? (
            <EmptyState icon={<FileSearch />} title={t("previewMissingTemplate")} description={t("previewMissingTemplateDesc")}
              actions={<Button asChild><Link href="/certificates?tab=templates">{t("goTemplates")}</Link></Button>} />
          ) : preview.state === "ready" ? (
            <EmptyState icon={<FileSearch />} title={t("previewEmpty")} description={t("previewEmptyDesc")}
              actions={<Button asChild><Link href={kind === "WINNER" ? "/results" : "/competition/marks"}>{t(kind === "WINNER" ? "goResults" : "goMarks")}</Link></Button>} />
          ) : preview.state === "error" ? (
            <EmptyState icon={<FileSearch />} title={t("previewError")} />
          ) : (
            <div className="skeleton aspect-[297/210] w-full rounded-[12px]" role="status" aria-label={t("previewLoading")} />
          )}
        </div>
      </section>
    </div>
  );
}
