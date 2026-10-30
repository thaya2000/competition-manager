"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/states";

export default function JudgeError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("judge.error");
  const c = useTranslations("common");
  return (
    <main className="mx-auto w-full max-w-md px-4 py-10 pt-safe">
      <ErrorState title={t("title")} description={t("desc")} action={<Button onClick={reset}>{c("tryAgain")}</Button>} />
    </main>
  );
}
