"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { MemorialCrest, MemorialPage } from "@/components/memorial";
import { Lamp } from "./lamp";
import { LanguageToggle } from "./language-toggle";
import { LoginForm } from "./login-form";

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
      <main className="flex min-h-dvh flex-col overflow-clip px-4 pb-safe pt-safe">
        <div className="flex justify-end py-3"><LanguageToggle /></div>
        <div className="flex flex-1 items-center justify-center py-4">
          <div className="animate-in grid w-full max-w-[420px] items-center gap-8 lg:max-w-[920px] lg:grid-cols-2 lg:gap-16">
            <MemorialCrest lang={lang} />
            <div className="signin w-full">
              {/* Slow bands of colour, so the glass has something to bend. */}
              <div className="signin-ribbons" aria-hidden><i /><i /><i /></div>
              <div
                className="signin-card px-5 pb-6 sm:px-9 sm:pb-9"
                onPointerMove={(e) => {
                  // The glass catches light where the mouse is.
                  const box = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty("--mx", `${e.clientX - box.left}px`);
                  e.currentTarget.style.setProperty("--my", `${e.clientY - box.top}px`);
                }}
              >
                <div className="signin-orb"><Lamp /></div>
                <div className="mb-6 flex flex-col items-center text-center">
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
        </div>
      </main>
    </MemorialPage>
  );
}
