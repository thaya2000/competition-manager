"use client";

import { useTranslations } from "next-intl";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";

export default function RouteError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("common");
  return <ErrorState title={t("somethingWrong")} description={t("somethingWrongDesc")} action={<Button onClick={reset}>{t("tryAgain")}</Button>} />;
}
