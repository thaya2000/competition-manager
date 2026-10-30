"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signInWithCode } from "@/server/actions/judge";
import { haptic } from "./haptics";

const ERROR_KEYS = ["invalid", "rate", "expired", "revoked", "notYet", "generic"] as const;
type ErrorKey = (typeof ERROR_KEYS)[number];

/** XXXX-XXXX as you type; keeps only letters and digits. */
function format(raw: string) {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export function JudgeSignInForm({ initialError }: { initialError?: string }) {
  const t = useTranslations("judge.signIn");
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<ErrorKey | null>(ERROR_KEYS.includes(initialError as ErrorKey) ? (initialError as ErrorKey) : null);
  const [pending, start] = useTransition();
  const ready = code.replace("-", "").length === 8;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || pending) return;
    setError(null);
    start(async () => {
      try {
        const res = await signInWithCode(code);
        if (res.ok) {
          haptic("success");
          router.replace("/judge/rounds");
          router.refresh();
        } else {
          haptic("error");
          setError(res.error);
        }
      } catch {
        setError("generic");
      }
    });
  }

  return (
    <form onSubmit={submit} className="w-full" noValidate>
      <div className="mb-6 flex size-16 items-center justify-center rounded-2xl bg-primary-soft text-primary">
        <KeyRound className="size-8" aria-hidden />
      </div>
      <h1 className="text-3xl font-semibold">{t("title")}</h1>
      <p className="mt-2 text-muted">{t("subtitle")}</p>

      <label htmlFor="judge-code" className="mb-2 mt-8 block text-sm font-medium">
        {t("codeLabel")}
      </label>
      <input
        id="judge-code"
        name="code"
        value={code}
        onChange={(e) => setCode(format(e.target.value))}
        inputMode="text"
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="go"
        maxLength={9}
        placeholder={t("codePlaceholder")}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "judge-code-error" : undefined}
        autoFocus
        className="nums h-16 w-full rounded-2xl border border-border bg-card px-4 text-center font-mono text-[28px] font-semibold uppercase tracking-[0.2em] shadow-sm placeholder:text-muted/50 focus-visible:border-primary aria-[invalid=true]:border-danger"
      />
      {error && (
        <p id="judge-code-error" role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {t(`errors.${error}`)}
        </p>
      )}

      <Button type="submit" size="lg" loading={pending} disabled={!ready} className="mt-6 h-14 w-full rounded-2xl text-lg">
        {pending ? t("checking") : t("continue")}
      </Button>
      <p className="mt-6 text-center text-sm text-muted">{t("help")}</p>
    </form>
  );
}
