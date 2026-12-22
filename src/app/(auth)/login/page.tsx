"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { MemorialCrest, MemorialPage } from "@/components/memorial";
import { HeroArt } from "./hero-art";
import { Lamp } from "./lamp";
import { LanguageToggle } from "./language-toggle";
import { LoginForm } from "./login-form";

/** Sparks of lamp light: [position across in %, start delay in seconds]. */
const MOTES = [[12, 0], [27, 4.5], [44, 2], [61, 7], [76, 3], [88, 8.5]];

export default function LoginPage() {
  const t = useTranslations("common");
  const router = useRouter();
  const lang = useLocale() === "ta" ? "ta" : "en";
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
    <MemorialPage>
      <main className="login min-h-dvh">
        <div className="login-lang"><LanguageToggle /></div>
        <section className="login-hero">
          <HeroArt />
          {MOTES.map(([left, delay]) => <span key={left} className="login-mote" style={{ left: `${left}%`, animationDelay: `${delay}s` }} aria-hidden />)}
          <MemorialCrest lang={lang} />
        </section>
        <section className="login-side">
          <div className="flex flex-1 items-center justify-center py-6">
            <div className="signin rise w-full max-w-[420px]" style={{ animationDelay: "200ms" }}>
              <div className="signin-card px-5 pb-6 sm:px-10 sm:pb-9">
                <div className="mb-6 flex flex-col items-center text-center">
                  <Lamp />
                  <p className="signin-greeting">{t("login.greeting")}</p>
                  <h1 className="text-2xl font-semibold sm:text-[1.75rem]">{t("login.title")}</h1>
                  <p className="mt-1 text-sm text-muted">{t("login.subtitle")}</p>
                </div>
                <LoginForm />
              </div>
              <p className="mt-5 text-center">
                <Link href="/judge" className="signin-judge press">
                  <KeyRound className="hidden size-4 sm:block" aria-hidden />{t("login.judges")}<ArrowRight className="signin-judge-arrow size-4" aria-hidden />
                </Link>
              </p>
            </div>
          </div>
        </section>
      </main>
    </MemorialPage>
  );
}
