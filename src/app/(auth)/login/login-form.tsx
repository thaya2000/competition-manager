"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Clock, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api/client";

type Problem = "invalid" | "limited" | "unavailable";

export function LoginForm() {
  const t = useTranslations("common.login");
  const ta = useTranslations("admin.login");
  const router = useRouter();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [show, setShow] = useState(false);
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-5"
      noValidate={false}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setProblem(null);
        start(async () => {
          try {
            const r = await apiPost("/api/auth/login", { email: fd.get("email"), password: fd.get("password") });
            if (r.ok) router.replace("/dashboard");
            else setProblem(r.error === "limited" || r.error === "invalid" ? r.error : "unavailable");
          } catch {
            setProblem("unavailable");
          }
        });
      }}
    >
      {problem && (
        <div role="alert" className={`flex gap-3 rounded-[12px] p-3 text-sm ${problem === "limited" ? "bg-warning-soft" : "bg-danger-soft"}`}>
          {problem === "limited" ? <Clock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /> : <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />}
          <div>
            <p className="font-medium">{problem === "limited" ? ta("limitedTitle") : ta("invalidTitle")}</p>
            <p className="text-muted">{problem === "limited" ? ta("limited") : problem === "invalid" ? t("invalid") : ta("unavailable")}</p>
          </div>
        </div>
      )}
      <Field label={t("email")} htmlFor="email">
        <div className="relative">
        <Input id="email" name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required autoFocus className="h-12 text-base" aria-invalid={problem === "invalid" || undefined} />
          <Mail className="signin-icon pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2" aria-hidden />
        </div>
      </Field>
      <Field label={t("password")} htmlFor="password">
        <div className="relative">
          <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required className="h-12 pr-12 text-base" aria-invalid={problem === "invalid" || undefined} />
          <Lock className="signin-icon pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2" aria-hidden />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? ta("hidePassword") : ta("showPassword")} aria-pressed={show} className="press absolute right-0 top-0 flex size-[3.25rem] items-center justify-center text-muted">
            {show ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
          </button>
        </div>
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t("signIn")}{!pending && <ArrowRight aria-hidden />}</Button>
    </form>
  );
}
