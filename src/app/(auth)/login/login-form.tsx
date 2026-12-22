"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowBigUpDash, ArrowRight, Clock, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api/client";

type Problem = "invalid" | "limited" | "unavailable";

export function LoginForm() {
  const t = useTranslations("common.login");
  const ta = useTranslations("admin.login");
  const router = useRouter();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-3.5"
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
      {/* The label rests inside the field and lifts once there is something in it. */}
      <div className="float-field">
        <Input id="email" name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required autoFocus placeholder=" " className="text-base" aria-invalid={problem === "invalid" || undefined} />
        <Mail className="signin-icon" aria-hidden />
        <label htmlFor="email">{t("email")}</label>
      </div>
      <div className="float-field">
        <Input id="password" name="password" onKeyDown={(e) => setCaps(e.getModifierState?.("CapsLock") ?? false)} onKeyUp={(e) => setCaps(e.getModifierState?.("CapsLock") ?? false)} onBlur={() => setCaps(false)} type={show ? "text" : "password"} autoComplete="current-password" required placeholder=" " className="pr-14 text-base" aria-invalid={problem === "invalid" || undefined} />
        <Lock className="signin-icon" aria-hidden />
        <label htmlFor="password">{t("password")}</label>
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? ta("hidePassword") : ta("showPassword")} aria-pressed={show} className="press absolute right-0.5 top-0.5 flex size-[3.5rem] items-center justify-center rounded-full text-muted">
          {show ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
        </button>
      </div>
      {caps && <p role="status" className="flex items-center gap-1.5 px-1 text-sm text-muted"><ArrowBigUpDash className="size-4 text-warning" aria-hidden />{t("capsLock")}</p>}
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t("signIn")}{!pending && <ArrowRight aria-hidden />}</Button>
    </form>
  );
}
