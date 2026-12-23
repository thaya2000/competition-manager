"use client";

import { useTranslations } from "next-intl";
import { previewIndexNumber, validateIndexPattern, type SequenceScope } from "@/domain";
import { Field, Input } from "@/components/ui/input";

const TOKENS = ["{YY}", "{YYYY}", "{CAT}", "{SEQ:4}"];

/** Pattern input with insertable tokens and a live preview computed by the domain formatter. */
export function IndexPatternField({
  value, onChange, scope, year, error,
}: {
  value: string;
  onChange: (v: string) => void;
  scope: SequenceScope;
  year: number;
  error?: string;
}) {
  const t = useTranslations("setup.indexPattern");
  const problems = validateIndexPattern(value);
  const shown = error ?? (problems[0] ? t(`problem.${problems[0]}`) : undefined);
  const preview = problems.length === 0 ? previewIndexNumber(value, { year }) : null;
  const second = problems.length === 0 ? previewIndexNumber(value, { year, seq: 43, categoryCode: "SR" }) : null;
  return (
    <div className="space-y-3">
      <Field label={t("label")} htmlFor="indexPattern" required error={shown} hint={t("hint")}>
        <Input
          id="indexPattern"
          name="indexPattern"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          aria-invalid={!!shown}
          aria-describedby={shown ? "indexPattern-error" : undefined}
          className="nums h-11 font-mono"
        />
      </Field>
      <div className="flex flex-wrap gap-2" aria-label={t("tokens")}>
        {TOKENS.map((tok) => (
          <button
            key={tok}
            type="button"
            onClick={() => onChange(value + tok)}
            className="press nums inline-flex h-11 items-center rounded-full border border-border bg-card px-4 font-mono text-sm [@media(hover:hover)]:hover:bg-primary-soft"
          >
            {tok}
          </button>
        ))}
      </div>
      <div className="rounded-[12px] bg-primary-soft px-4 py-3" aria-live="polite">
        <p className="text-xs font-medium text-muted">{t("preview")}</p>
        {preview ? (
          <p className="nums display mt-1 text-2xl font-bold text-primary">
            {preview}
            <span className="ml-3 text-base font-medium text-muted">{second}</span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">{t("previewInvalid")}</p>
        )}
        <p className="mt-1 text-xs text-muted">{t(scope === "CATEGORY" ? "scopeCategory" : "scopeEdition")}</p>
      </div>
    </div>
  );
}
