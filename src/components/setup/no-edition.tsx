import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CalendarRange, Plus } from "lucide-react";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";

/** Shown by setup pages that need an edition before anything can be configured. */
export async function NoEdition() {
  const t = await getTranslations("setup.edition");
  return (
    <EmptyState
      icon={<CalendarRange />}
      title={t("emptyTitle")}
      description={t("emptyDesc")}
      actions={<Button asChild size="lg"><Link href="/setup/edition/new"><Plus /> {t("new")}</Link></Button>}
    />
  );
}
