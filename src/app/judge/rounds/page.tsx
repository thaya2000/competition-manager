"use client";

import { useFormatter, useTranslations } from "next-intl";
import { ClipboardList } from "lucide-react";
import { JudgeLocaleToggle } from "@/components/judge/locale-toggle";
import { JudgeSignOutButton } from "@/components/judge/sign-out-button";
import { JudgeRoundCardView } from "@/components/judge/round-card";
import type { JudgeRoundCard } from "@/components/judge/types";
import { Loaded, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import type { JudgeSession } from "@/lib/api/judge";

function Rounds({ judge, cards }: { judge: JudgeSession["judge"]; cards: JudgeRoundCard[] }) {
  const t = useTranslations("judge.rounds");
  const f = useFormatter();
  const open = cards.filter((c) => !c.submitted && c.status !== "LOCKED" && c.status !== "PUBLISHED");
  const rest = cards.filter((c) => !open.includes(c));

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-safe pt-safe">
      <header className="flex items-center justify-between gap-2 py-3">
        <JudgeLocaleToggle />
        <JudgeSignOutButton />
      </header>
      <div className="mb-5 mt-2">
        <h1 className="text-3xl font-semibold">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("greeting", { name: judge.name })}</p>
        <p className="nums text-xs text-muted">{t("sessionEnds", { time: f.dateTime(new Date(judge.expiresAt), { dateStyle: "medium", timeStyle: "short" }) })}</p>
      </div>

      {cards.length === 0 ? (
        <EmptyState icon={<ClipboardList />} title={t("emptyTitle")} description={t("emptyDesc")} />
      ) : (
        <div className="space-y-3">
          {[...open, ...rest].map((c) => (
            <JudgeRoundCardView key={c.roundId} card={c} />
          ))}
          {open.length > 0 && <p className="pt-2 text-center text-sm text-muted">{t("next")}</p>}
        </div>
      )}
    </main>
  );
}

export default function JudgeRoundsPage() {
  const session = useApi<JudgeSession>("/api/judge/session", { gcTime: 0 });
  const rounds = useApi<{ items: JudgeRoundCard[] }>("/api/judge/judge-rounds", { gcTime: 0 });
  return <Loaded query={session}>{(s) => <Loaded query={rounds}>{(r) => <Rounds judge={s!.judge} cards={r!.items} />}</Loaded>}</Loaded>;
}
