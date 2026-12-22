"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { JudgeSignInForm } from "@/components/judge/sign-in-form";
import { JudgeLocaleToggle } from "@/components/judge/locale-toggle";

function SignIn() {
  const t = useTranslations("judge");
  const router = useRouter();
  const sp = useSearchParams();
  const token = sp.get("t");
  // Not apiGet: "not signed in" is the normal answer here, not a reason to redirect.
  const session = useQuery({ queryKey: ["judge-signed-in"], queryFn: async () => (await fetch("/api/judge/session", { cache: "no-store" })).ok, enabled: !token, gcTime: 0 });
  useEffect(() => {
    // A scanned QR code: the server checks it, sets the cookie and comes back here.
    if (token) window.location.replace(`/api/judge/link?t=${encodeURIComponent(token)}`);
    else if (session.data) router.replace("/judge/rounds");
  }, [token, session.data, router]);
  if (token || session.data !== false) return null;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-safe pt-safe">
      <div className="flex items-center justify-between py-3">
        <span className="text-sm font-semibold uppercase tracking-wider text-muted">{t("brand")}</span>
        <JudgeLocaleToggle />
      </div>
      <div className="flex flex-1 items-center py-6">
        <JudgeSignInForm initialError={sp.get("error") ?? undefined} />
      </div>
    </main>
  );
}

export default function JudgePage() {
  return (
    <Suspense>
      <SignIn />
    </Suspense>
  );
}
