"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Trophy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LanguageToggle } from "./language-toggle";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  const t = useTranslations("common");
  const router = useRouter();
  // Someone already signed in goes straight on. A plain fetch: "not signed in" is the normal answer here.
  const session = useQuery({
    queryKey: ["signed-in"],
    queryFn: async () => ((await (await fetch("/api/auth/session", { cache: "no-store" })).json()) as { user: unknown }).user !== null,
    gcTime: 0,
  });
  useEffect(() => {
    if (session.data) router.replace("/dashboard");
  }, [session.data, router]);
  return (
    <main className="h-app relative flex flex-col overflow-y-auto bg-[radial-gradient(900px_500px_at_15%_-10%,color-mix(in_oklab,var(--primary)_16%,transparent),transparent),radial-gradient(700px_450px_at_100%_0%,color-mix(in_oklab,var(--accent)_10%,transparent),transparent)] px-4 pb-safe pt-safe">
      <div className="flex justify-end py-3"><LanguageToggle /></div>
      <div className="flex flex-1 items-center justify-center py-6">
        <div className="animate-in w-full max-w-[400px]">
          <div className="mb-8 flex flex-col items-center text-center">
            <span className="mb-4 flex size-16 items-center justify-center rounded-[20px] bg-gradient-to-br from-primary to-[color-mix(in_oklab,var(--primary)_60%,#8b5cf6)] text-primary-fg shadow-lg"><Trophy className="size-8" aria-hidden /></span>
            <p className="mb-1 text-sm font-medium text-muted">{t("appName")}</p>
            <h1 className="text-3xl font-semibold">{t("login.title")}</h1>
            <p className="mt-1.5 text-muted">{t("login.subtitle")}</p>
          </div>
          <div className="rounded-[20px] border border-border bg-card p-6 shadow-lg sm:p-8">
            <LoginForm />
          </div>
          <p className="mt-6 text-center">
            <Link href="/judge" className="press inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium text-primary [@media(hover:hover)]:hover:bg-primary-soft">
              {t("login.judges")}<ArrowRight className="size-4" aria-hidden />
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
