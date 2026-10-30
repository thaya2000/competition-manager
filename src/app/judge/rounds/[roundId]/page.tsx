import { redirect } from "next/navigation";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Ban } from "lucide-react";
import { getJudgeSession } from "@/lib/judge/session";
import { judgeMarkingData } from "@/server/queries/judge";
import { MarkingClient } from "@/components/judge/marking-client";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";

export default async function JudgeMarkingPage({ params }: { params: Promise<{ roundId: string }> }) {
  const { roundId } = await params;
  const session = await getJudgeSession();
  if (!session) redirect("/judge");
  const [locale, t, tr] = await Promise.all([getLocale(), getTranslations("judge.error"), getTranslations("judge.marking")]);
  const data = await judgeMarkingData(session.judgeId, roundId, locale);
  if (!data) {
    return (
      <main className="mx-auto max-w-md px-4 py-10 pt-safe">
        <EmptyState
          icon={<Ban />}
          title={t("notFoundTitle")}
          description={t("notFoundDesc")}
          actions={
            <Button asChild>
              <Link href="/judge/rounds">{tr("back")}</Link>
            </Button>
          }
        />
      </main>
    );
  }
  // key: a locale switch or fresh server data remounts local state from the database.
  return <MarkingClient key={`${roundId}:${locale}`} data={data} />;
}
