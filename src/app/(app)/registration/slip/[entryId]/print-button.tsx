"use client";

import { useTranslations } from "next-intl";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton() {
  const t = useTranslations("register");
  return (
    <Button size="lg" onClick={() => window.print()}>
      <Printer /> {t("slip.print")}
    </Button>
  );
}
