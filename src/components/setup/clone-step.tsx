"use client";

import { editionLabel } from "@/domain/editionLabel";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/states";
import { cloneIntoEdition } from "@/lib/api/setup";
import type { CloneSource } from "@/lib/api/setup-types";
import type { CloneOptions } from "./schemas";
import { useRun } from "./use-run";

const KINDS = ["categories", "schemes", "competitions", "rooms", "templates"] as const;

/** Optional step: copy configuration (never people or entries) from an earlier edition. */
export function CloneStep({
  targetId, sources, locale, onDone, onSkip,
}: {
  targetId: string;
  sources: CloneSource[];
  locale: string;
  onDone: () => void;
  onSkip: () => void;
}) {
  const t = useTranslations("setup.clone");
  const common = useTranslations("common");
  const { run, pending } = useRun();
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? "");
  const [opts, setOpts] = useState<CloneOptions>({ categories: true, schemes: true, competitions: true, rooms: true, templates: true });
  const source = sources.find((s) => s.id === sourceId);

  if (sources.length === 0) {
    return (
      <EmptyState
        icon={<Copy />}
        title={t("emptyTitle")}
        description={t("emptyDesc")}
        actions={<Button size="lg" onClick={onSkip}>{common("next")}</Button>}
      />
    );
  }

  // Competitions only make sense with their categories and schemes.
  const toggle = (k: (typeof KINDS)[number], on: boolean) =>
    setOpts((p) => {
      const n = { ...p, [k]: on };
      if (k === "competitions" && on) {
        n.categories = true;
        n.schemes = true;
      }
      if ((k === "categories" || k === "schemes") && !on) n.competitions = false;
      return n;
    });

  const anything = KINDS.some((k) => opts[k] && (source?.counts[k] ?? 0) > 0);

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">{t("intro")}</p>
      <Field label={t("source")} htmlFor="cloneSource">
        <Select id="cloneSource" className="h-11" value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>{editionLabel(s.year, locale === "ta" && s.nameTa ? s.nameTa : s.name)}</option>
          ))}
        </Select>
      </Field>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">{t("copy")}</legend>
        {KINDS.map((k) => {
          const n = source?.counts[k] ?? 0;
          return (
            <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[12px] border border-border bg-card px-4 py-2">
              <input
                type="checkbox"
                className="size-5 accent-[var(--primary)]"
                checked={opts[k] && n > 0}
                disabled={n === 0}
                onChange={(e) => toggle(k, e.target.checked)}
              />
              <span className="flex-1 text-sm font-medium">{t(`kind.${k}`)}</span>
              <span className="nums text-sm text-muted">{n}</span>
            </label>
          );
        })}
      </fieldset>
      <p className="rounded-[12px] bg-info-soft px-4 py-3 text-sm text-info">{t("notCopied")}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="lg" onClick={onSkip}>{t("skip")}</Button>
        <Button
          size="lg"
          loading={pending}
          disabled={!anything}
          onClick={() =>
            run(
              () => cloneIntoEdition(targetId, sourceId, opts),
              (r) => {
                const total = Object.values(r.copied).reduce((a, b) => a + b, 0);
                toast.success(t("done", { count: total }));
                onDone();
              },
            )
          }
        >
          {t("action")}
        </Button>
      </div>
    </div>
  );
}
