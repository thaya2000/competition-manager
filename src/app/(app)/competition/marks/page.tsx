"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ClipboardList, Lock, Keyboard } from "lucide-react";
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
      <PageHeader
        title={`${round.competition} · ${round.label}`}
        description={round.category}
        crumbs={[{ label: t("crumb"), href: "/competition/marks" }, { label: round.label }]}
        actions={<StatusBadge status={round.status} />}
      />
      {data.slots.length === 0 ? (
        <EmptyState
          icon={<Lock />} title={t("noJudges")} description={t("noJudgesDesc")}
          actions={can({ role }, "judges.manage") ? <Button asChild><Link href="/competition/judges">{t("assignJudges")}</Link></Button> : undefined}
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
            canUnlock={can({ role }, "marksheet.unlock")}
            canLock={can({ role }, "planning.manage")}
            canSwitch={can({ role }, "planning.manage")}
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
      <PageHeader title={t("title")} description={t("subtitle")} crumbs={[{ label: t("crumb") }]} />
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
