"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ClipboardList, Lock, Keyboard } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/page-header";
import { SheetEditor } from "@/components/marks/sheet-editor";
import { RoundList } from "@/components/marks/round-list";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import type { MarkableRound, SheetData } from "@/lib/api/marks";
import { can, type Role } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";

const sheetPath = (round: string, slot: number | null) => `/api/marks/get-sheet-data?roundId=${encodeURIComponent(round)}${slot === null ? "" : `&slot=${slot}`}`;

function Sheet({ data, slot, role }: { data: SheetData; slot: number | null; role: Role }) {
  const t = useTranslations("marks");
  const { round } = data;
  return (
    <>
      <header className="mb-3 flex items-center gap-3">
        <Link href="/competition/marks" aria-label={t("backToRounds")} title={t("backToRounds")}
          className="press flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card shadow-sm [@media(hover:hover)]:hover:bg-primary-soft">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="mr-1 break-words text-xl font-bold tracking-tight sm:text-2xl">{round.competition}</h1>
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">{round.category}</span>
          <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-semibold text-muted">{round.label}</span>
        </div>
        <StatusBadge status={round.status} />
      </header>
      {data.slots.length === 0 ? (
        <EmptyState
          icon={<Lock />} title={t("noJudges")} description={t("noJudgesDesc")}
          actions={can({ role }, "judges.manage") ? <Button asChild><Link href="/competition/judges">{t("assignJudges")}</Link></Button> : undefined}
        />
      ) : (
        <>
          <SheetEditor
            key={`${round.id}:${slot}`}
            data={data}
            canUnlock={can({ role }, "marksheet.unlock")}
            canLock={can({ role }, "planning.manage")}
            canSwitch={can({ role }, "planning.manage")}
            judges={
          <nav aria-label={t("slots")} className="flex max-w-full gap-2 overflow-x-auto">
            {data.slots.map((s) => (
              <Link
                key={s.slot}
                href={`/competition/marks?round=${round.id}&slot=${s.slot}`}
                aria-current={s.slot === slot ? "page" : undefined}
                className={cn(
                  "press flex min-h-11 shrink-0 items-center gap-2 rounded-full border bg-card py-1 pl-1.5 pr-4 transition-colors",
                  s.slot === slot ? "border-primary bg-primary-soft" : "border-border [@media(hover:hover)]:hover:border-primary/50",
                )}
              >
                <span aria-hidden className={cn("nums flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold", s.slot === slot ? "bg-gradient-to-br from-[#ee8a3c] to-[#b4470f] text-white shadow-md" : "bg-primary-soft text-primary")}>J{s.slot}</span>
                <span className="whitespace-nowrap text-sm font-semibold">{s.judgeName}</span>
                {s.submitted && <Lock className="ml-auto size-4 text-success" aria-label={t("submittedShort")} />}
              </Link>
            ))}
          </nav>
            }
          />
        </>
      )}
    </>
  );
}

function Rounds({ editionId }: { editionId: string }) {
  const t = useTranslations("marks");
  const query = useApi<{ items: MarkableRound[] }>(`/api/marks/list-markable-rounds?editionId=${editionId}`);
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <Loaded query={query}>{(d) => <RoundList rounds={d!.items} />}</Loaded>
    </>
  );
}

function Round({ roundId, slotParam, role }: { roundId: string; slotParam: number | null; role: Role }) {
  const t = useTranslations("marks");
  // Without a slot in the address, the first one still to be submitted is shown.
  const first = useApi<SheetData>(sheetPath(roundId, slotParam));
  const slot = slotParam ?? first.data?.slots.find((s) => !s.submitted)?.slot ?? first.data?.slots[0]?.slot ?? null;
  const chosen = useApi<SheetData>(slotParam === null && slot !== null ? sheetPath(roundId, slot) : null);
  return (
    <Loaded query={slotParam === null && slot !== null ? chosen : first}>
      {(data) =>
        data ? (
          <Sheet data={data} slot={slot} role={role} />
        ) : (
          <>
            <PageHeader title={t("title")} crumbs={[{ label: t("crumb") }]} />
            <EmptyState icon={<Keyboard />} title={t("roundMissing")} actions={<Button asChild><Link href="/competition/marks">{t("backToRounds")}</Link></Button>} />
          </>
        )
      }
    </Loaded>
  );
}

function FromUrl({ editionId, role }: { editionId: string; role: Role }) {
  const sp = useSearchParams();
  const round = sp.get("round");
  if (!round) return <Rounds editionId={editionId} />;
  return <Round roundId={round} slotParam={sp.get("slot") ? Number(sp.get("slot")) : null} role={role} />;
}

export default function MarkEntryPage() {
  const t = useTranslations("marks");
  return (
    <StaffPage need="marks.enter">
      {({ edition, role }) =>
        edition ? (
          <Suspense>
            <FromUrl editionId={edition.id} role={role} />
          </Suspense>
        ) : (
          <>
            <PageHeader title={t("title")} crumbs={[{ label: t("crumb") }]} />
            <EmptyState icon={<ClipboardList />} title={t("noEdition")} />
          </>
        )
      }
    </StaffPage>
  );
}
