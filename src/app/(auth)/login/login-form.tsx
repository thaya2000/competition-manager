"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { loginAction } from "./actions";

export function LoginForm() {
  const t = useTranslations("common.login");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError(null);
        start(async () => {
          const r = await loginAction(String(fd.get("email")), String(fd.get("password")));
          if (r === "ok") router.replace("/dashboard");
          else setError(r === "limited" ? t("tooMany") : t("invalid"));
        });
      }}
    >
      <Field label={t("email")} htmlFor="email" error={error ?? undefined}>
        <Input id="email" name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" required autoFocus aria-describedby={error ? "email-error" : undefined} />
      </Field>
      <Field label={t("password")} htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t("signIn")}</Button>
    </form>
  );
}
