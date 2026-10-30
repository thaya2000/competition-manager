"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Award, CheckCircle2, Download, FileSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/states";
import { cn } from "@/lib/utils";
import { generateChunk, planGeneration, previewGeneration } from "@/server/actions/certificates";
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

  const allCompetitions = useMemo(() => options.categories.flatMap((c) => c.competitions.map((x) => ({ id: x.id, label: `${c.label} · ${x.label}` }))), [options.categories]);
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

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <Card>
        <CardContent className="space-y-5">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("kind")}</legend>
            <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-primary-soft p-1">
              {(["WINNER", "PARTICIPATION"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                  className={cn("press min-h-11 rounded-[8px] px-3 text-sm font-medium", kind === k ? "bg-card text-primary shadow-sm" : "text-muted")}
                >
                  {tk(`kind.${k}`)}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted">{hint}</p>
          </fieldset>

          <Field label={t("language")} htmlFor="cert-lang">
            <Select id="cert-lang" className="h-11 text-base" value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              <option value="entry">{t("langEntry")}</option>
              <option value="en">{t("langEn")}</option>
              <option value="ta">{t("langTa")}</option>
            </Select>
          </Field>

          <Field label={t("scope")} htmlFor="cert-scope">
            <Select id="cert-scope" className="h-11 text-base" value={scopeType} onChange={(e) => setScopeType(e.target.value as ScopeType)}>
              <option value="all">{t("scopeAll")}</option>
              <option value="category">{t("scopeCategory")}</option>
              <option value="competition">{t("scopeCompetition")}</option>
            </Select>
          </Field>
          {scopeType === "category" && (
            <Field label={t("pickCategory")} htmlFor="cert-cat">
              <Select id="cert-cat" className="h-11 text-base" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {options.categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </Select>
            </Field>
          )}
          {scopeType === "competition" && (
            <Field label={t("pickCompetition")} htmlFor="cert-comp">
              <Select id="cert-comp" className="h-11 text-base" value={effectiveCompetition} onChange={(e) => setCompetitionId(e.target.value)}>
                {allCompetitions.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </Select>
            </Field>
          )}

          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={onlyUnprinted} onChange={(e) => setOnlyUnprinted(e.target.checked)} />
            {t("onlyUnprinted")}
          </label>

          <Field label={t("label")} htmlFor="cert-label">
            <Input id="cert-label" className="h-11 text-base" value={label} maxLength={80} placeholder={t("labelPlaceholder")} onChange={(e) => setLabel(e.target.value)} />
          </Field>

          <div className="border-t border-border pt-4">
            <p className="nums text-sm font-medium" aria-live="polite">{preview.state === "ready" ? t("eligible", { count: total }) : " "}</p>
            <p className="mt-0.5 text-xs text-muted">{t("batchesNote", { size: 50 })}</p>
            {busy && run && (
              <div className="mt-3" role="status">
                <div className="h-2 overflow-hidden rounded-full bg-primary-soft">
                  <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.round((run.done / run.total) * 100)}%` }} />
                </div>
                <p className="nums mt-1.5 text-xs text-muted">
                  {t("running", { part: run.part, parts: run.parts })} · {t("progress", { done: run.done, total: run.total })}
                </p>
              </div>
            )}
            {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
            {result && (
              <div className="mt-3 rounded-[10px] bg-success-soft p-3 text-sm text-success" role="status">
                <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="size-4" aria-hidden />{t("done", { count: result.count, batches: result.batches })}</p>
                <p className="mt-1 text-xs">{t("next")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {result.ids.length > 1 && (
                    <Button asChild size="sm" className="min-h-11"><a href={`/api/certificates/zip?ids=${result.ids.join(",")}`}><Download aria-hidden />{t("downloadZip")}</a></Button>
                  )}
                  <Button asChild variant="secondary" size="sm" className="min-h-11"><Link href="/certificates?tab=batches">{t("openBatches")}</Link></Button>
                </div>
              </div>
            )}
            <Button className="mt-4 h-12 w-full" size="lg" disabled={total === 0 || !scopeReady} loading={busy} onClick={generate}>
              <Award aria-hidden />
              {t("action", { count: total })}
            </Button>
          </div>
        </CardContent>
      </Card>

      <section aria-label={t("preview")} className="min-w-0">
        <h2 className="mb-2 text-sm font-medium text-muted">{preview.state === "ready" && preview.name ? t("previewFor", { name: preview.name }) : t("preview")}</h2>
        {preview.state === "ready" && preview.document ? (
          <CertificatePreview srcDoc={preview.document} spec={preview.spec} title={t("preview")} />
        ) : preview.state === "ready" && preview.missingTemplate ? (
          <EmptyState icon={<FileSearch />} title={t("previewMissingTemplate")} description={t("previewMissingTemplateDesc")} />
        ) : preview.state === "ready" ? (
          <EmptyState icon={<FileSearch />} title={t("previewEmpty")} description={t("previewEmptyDesc")} />
        ) : preview.state === "error" ? (
          <EmptyState icon={<FileSearch />} title={t("previewError")} />
        ) : (
          <div className="skeleton aspect-[297/210] w-full rounded-[12px]" role="status" aria-label={t("previewLoading")} />
        )}
      </section>
    </div>
  );
}
