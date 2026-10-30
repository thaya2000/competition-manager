import { redirect } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ClipboardList } from "lucide-react";
import { getJudgeSession } from "@/lib/judge/session";
import { judgeRounds } from "@/server/queries/judge";
import { JudgeLocaleToggle } from "@/components/judge/locale-toggle";
import { JudgeSignOutButton } from "@/components/judge/sign-out-button";
import { JudgeRoundCardView } from "@/components/judge/round-card";
import { EmptyState } from "@/components/states";

export default async function JudgeRoundsPage() {
  const session = await getJudgeSession();
  if (!session) redirect("/judge");
  const [locale, t, f] = await Promise.all([getLocale(), getTranslations("judge.rounds"), getFormatter()]);
  const cards = await judgeRounds(session.judgeId, locale);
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
        <p className="mt-1 text-muted">{t("greeting", { name: session.judgeName })}</p>
        <p className="nums text-xs text-muted">{t("sessionEnds", { time: f.dateTime(session.expiresAt, { dateStyle: "medium", timeStyle: "short" }) })}</p>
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
