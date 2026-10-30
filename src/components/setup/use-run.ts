"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import type { ActionResult } from "./schemas";

/** Runs a server action in a transition; toasts a translated error when it fails. */
export function useRun() {
  const t = useTranslations("setup.errors");
  const [pending, start] = useTransition();
  const message = (code: string) => (t.has(code) ? t(code) : t("generic"));
  function run<T extends object>(fn: () => Promise<ActionResult<T>>, onOk?: (r: { ok: true } & T) => void, onFail?: (r: Extract<ActionResult<T>, { ok: false }>) => void) {
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) onOk?.(r);
        else if (onFail) onFail(r);
        else toast.error(message(r.error));
      } catch {
        toast.error(t("generic"));
      }
    });
  }
  return { run, pending, message };
}
