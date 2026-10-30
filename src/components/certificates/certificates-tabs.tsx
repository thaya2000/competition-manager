"use client";

import { useTranslations } from "next-intl";
import { Tabs, TabsContent } from "@/components/ui/tabs";

export type CertTab = "generate" | "batches" | "templates";

/** Server-rendered panels passed in as slots; tab choice is kept in the URL (?tab=). */
export function CertificatesTabs({ initial, batchCount, generate, batches, templates }: { initial: CertTab; batchCount: number; generate: React.ReactNode; batches: React.ReactNode; templates: React.ReactNode }) {
  const t = useTranslations("certificates.tabs");
  return (
    <Tabs
      defaultValue={initial}
      onValueChange={(v) => window.history.replaceState(null, "", v === "generate" ? "/certificates" : `/certificates?tab=${v}`)}
      items={[
        { value: "generate", label: t("generate") },
        { value: "batches", label: t("batches"), count: batchCount },
        { value: "templates", label: t("templates") },
      ]}
    >
      <TabsContent value="generate" className="pt-6">{generate}</TabsContent>
      <TabsContent value="batches" className="pt-6">{batches}</TabsContent>
      <TabsContent value="templates" className="pt-6">{templates}</TabsContent>
    </Tabs>
  );
}
