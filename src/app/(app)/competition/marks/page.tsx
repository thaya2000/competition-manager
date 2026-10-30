import Link from "next/link";
import { ClipboardList, Lock, Keyboard } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SheetEditor } from "@/components/marks/sheet-editor";
import { RoundList } from "@/components/marks/round-list";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { currentEdition } from "@/lib/edition";
import { cn } from "@/lib/utils";
import { getSheetData, listMarkableRounds } from "@/server/queries/marks";

export default async function MarkEntryPage({ searchParams }: { searchParams: Promise<{ round?: string; slot?: string }> }) {
  const user = await requireUser();
  const [sp, locale, t, edition] = await Promise.all([searchParams, getLocale(), getTranslations("marks"), currentEdition()]);
  const crumbs = [{ label: t("crumb") }];

  if (!edition) {
    return (
      <>
        <PageHeader title={t("title")} crumbs={crumbs} />
        <EmptyState icon={<ClipboardList />} title={t("noEdition")} />
      </>
    );
  }

  if (!sp.round) {
    const rounds = await listMarkableRounds(edition.id, locale);
    return (
      <>
        <PageHeader title={t("title")} description={t("subtitle")} crumbs={crumbs} />
        <RoundList rounds={rounds} />
      </>
    );
  }

  const slotParam = sp.slot ? Number(sp.slot) : null;
  const first = await getSheetData(sp.round, slotParam, locale);
  if (!first) {
    return (
      <>
        <PageHeader title={t("title")} crumbs={crumbs} />
        <EmptyState icon={<Keyboard />} title={t("roundMissing")} actions={<Button asChild><Link href="/competition/marks">{t("backToRounds")}</Link></Button>} />
      </>
    );
  }
  const slot = slotParam ?? first.slots.find((s) => !s.submitted)?.slot ?? first.slots[0]?.slot ?? null;
  const data = slotParam === null && slot !== null ? ((await getSheetData(sp.round, slot, locale)) ?? first) : first;
  const { round } = data;

  return (
    <>
      <PageHeader
        title={`${round.competition} · ${round.label}`}
        description={round.category}
        crumbs={[{ label: t("crumb"), href: "/competition/marks" }, { label: round.label }]}
        actions={<StatusBadge status={round.status} />}
      />
      {data.slots.length === 0 ? (
        <EmptyState
          icon={<Lock />} title={t("noJudges")} description={t("noJudgesDesc")}
          actions={can(user, "judges.manage") ? <Button asChild><Link href="/competition/judges">{t("assignJudges")}</Link></Button> : undefined}
        />
      ) : (
        <>
          <nav aria-label={t("slots")} className="mb-4 flex gap-2 overflow-x-auto pb-1">
            {data.slots.map((s) => (
              <Link
                key={s.slot}
                href={`/competition/marks?round=${round.id}&slot=${s.slot}`}
                aria-current={s.slot === slot ? "page" : undefined}
                className={cn(
                  "press flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium",
                  s.slot === slot ? "border-primary bg-primary-soft text-primary" : "border-border bg-card text-foreground [@media(hover:hover)]:hover:bg-primary-soft",
                )}
              >
                <span>{t("slot", { slot: s.slot })}</span>
                <span className="text-muted">{s.judgeName}</span>
                {s.submitted && <Lock className="size-3.5 text-success" aria-label={t("submittedShort")} />}
              </Link>
            ))}
          </nav>
          <SheetEditor
            key={`${round.id}:${slot}`}
            data={data}
            canUnlock={can(user, "marksheet.unlock")}
            canLock={can(user, "planning.manage")}
            canSwitch={can(user, "planning.manage")}
          />
        </>
      )}
    </>
  );
}
