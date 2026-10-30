import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getJudgeSession } from "@/lib/judge/session";
import { JudgeSignInForm } from "@/components/judge/sign-in-form";
import { JudgeLocaleToggle } from "@/components/judge/locale-toggle";

export default async function JudgePage({ searchParams }: { searchParams: Promise<{ t?: string; e?: string }> }) {
  const { t: token, e } = await searchParams;
  if (token) redirect(`/judge/link?t=${encodeURIComponent(token)}`);
  if (await getJudgeSession()) redirect("/judge/rounds");
  const t = await getTranslations("judge");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-safe pt-safe">
      <div className="flex items-center justify-between py-3">
        <span className="text-sm font-semibold uppercase tracking-wider text-muted">{t("brand")}</span>
        <JudgeLocaleToggle />
      </div>
      <div className="flex flex-1 items-center py-6">
        <JudgeSignInForm initialError={e} />
      </div>
    </main>
  );
}
