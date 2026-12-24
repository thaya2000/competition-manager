"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Pencil } from "lucide-react";
import { indexSegments, previewIndexNumber, scopeFor, validateIndexPattern, type SequenceScope } from "@/domain";
import { Field, Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Ready-made styles, so nobody has to type the codes. */
const STYLES = ["{YY}-{CAT}-{SEQ:4}", "{CAT}-{SEQ:3}", "{YYYY}-{SEQ:4}", "{SEQ:3}"];
const TOKENS = ["{YY}", "{YYYY}", "{CAT}", "{SEQ:4}"];
const card = "press relative flex cursor-pointer rounded-[16px] border-2 border-border bg-card p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:disabled]:cursor-default has-[:disabled]:opacity-50";

/**
 * How entry numbers look and when they start again: a sample number with its parts named, ready-made styles,
 * and the raw pattern for those who want their own.
 */
export function IndexPatternField({
  value, onChange, scope, onScope, year, error,
}: {
  value: string;
  onChange: (v: string) => void;
  scope: SequenceScope;
  onScope: (s: SequenceScope) => void;
  year: number;
  error?: string;
}) {
  const t = useTranslations("setup.indexPattern");
  const problems = validateIndexPattern(value);
  const shown = error ?? (problems[0] ? t(`problem.${problems[0]}`) : undefined);
  const [own, setOwn] = useState(() => !STYLES.includes(value));
  const sample = (pattern: string) => previewIndexNumber(pattern, { year, seq: 1 });
  const hasGroup = value.includes("{CAT}");
  // A number without the age group cannot restart per group: two children would share it.
  const set = (pattern: string) => {
    onChange(pattern);
    const allowed = scopeFor(pattern, scope);
    if (allowed !== scope) onScope(allowed);
  };
  return (
    <div className="space-y-5">
      <div className="rounded-[20px] bg-primary-soft px-3 py-4 text-center" aria-live="polite">
        <p className="text-sm text-muted">{t("preview")}</p>
        {problems.length === 0 ? (
          <div className="mt-2 flex flex-wrap items-start justify-center gap-1">
            {indexSegments(value, { year, seq: 1, categoryCode: "JR" }).map((p, i) => (
              <span key={i} className="flex flex-col items-center gap-1">
                <span className={cn("nums display text-3xl font-bold sm:text-4xl", p.kind ? "rounded-[12px] bg-card px-3 py-1 text-primary shadow-sm" : "py-1 text-muted")}>{p.text}</span>
                {p.kind && <span className="text-xs text-muted">{t(`part.${p.kind}`)}</span>}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">{t("previewInvalid")}</p>
        )}
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t("pick")}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STYLES.map((s) => (
            <label key={s} className={cn(card, "min-h-14 items-center justify-center")}>
              <input type="radio" name="indexStyle" className="sr-only" checked={!own && value === s} onChange={() => { setOwn(false); set(s); }} />
              <span className="nums text-base font-semibold">{sample(s)}</span>
              {!own && value === s && <Check className="absolute right-1.5 top-1.5 size-3.5 text-primary" aria-hidden />}
            </label>
          ))}
        </div>
        <button type="button" aria-expanded={own} onClick={() => setOwn((o) => !o)} className="press mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary">
          <Pencil className="size-4" aria-hidden /> {t("own")}
        </button>
        {(own || !!shown) && (
          <div className="space-y-2">
            <Field label={t("label")} htmlFor="indexPattern" required error={shown} hint={t("hint")}>
              <Input id="indexPattern" name="indexPattern" value={value} onChange={(e) => set(e.target.value)} spellCheck={false} autoCapitalize="none" autoCorrect="off"
                aria-invalid={!!shown} aria-describedby={shown ? "indexPattern-error" : undefined} className="nums h-11 font-mono" />
            </Field>
            <div className="flex flex-wrap gap-2" aria-label={t("tokens")}>
              {TOKENS.map((tok) => (
                <button key={tok} type="button" onClick={() => set(value + tok)} className="press nums inline-flex h-11 items-center rounded-full border border-border bg-card px-4 font-mono text-sm [@media(hover:hover)]:hover:bg-primary-soft">
                  {tok}
                </button>
              ))}
            </div>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t("restart")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["CATEGORY", "EDITION"] as const).map((s) => (
            <label key={s} className={cn(card, "flex-col gap-1")}>
              <input type="radio" name="sequenceScope" className="sr-only" checked={scope === s} disabled={s === "CATEGORY" && !hasGroup} onChange={() => onScope(s)} />
              <span className="text-sm font-semibold">{t(`scope.${s}`)}</span>
              <span className="nums whitespace-pre-line text-xs text-muted">{t(`example.${s}`)}</span>
              {scope === s && <Check className="absolute right-2 top-2 size-4 text-primary" aria-hidden />}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">{t(hasGroup ? "kept" : "needsGroup")}</p>
      </fieldset>
    </div>
  );
}
