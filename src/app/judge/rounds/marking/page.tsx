"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Ban } from "lucide-react";
import { MarkingClient } from "@/components/judge/marking-client";
import type { JudgeMarkingData } from "@/components/judge/types";
import { Loaded, useApi } from "@/components/setup/staff-page";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/states";
import { withQueryId } from "@/components/with-query-id";

function JudgeMarkingPage({ id: roundId }: { id: string }) {
  const locale = useLocale();
  const t = useTranslations("judge.error");
  const tr = useTranslations("judge.marking");
  // gcTime 0: the screen keeps its own copy of the marks, so it must start from fresh data each time.
  const query = useApi<JudgeMarkingData>(`/api/judge/judge-marking-data?roundId=${encodeURIComponent(roundId)}&locale=${locale}`, { gcTime: 0 });
  return (
    <Loaded query={query}>
      {(data) =>
        data ? (
          <MarkingClient key={`${roundId}:${locale}`} data={data} />
        ) : (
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
        )
      }
    </Loaded>
  );
}

export default withQueryId(JudgeMarkingPage);
