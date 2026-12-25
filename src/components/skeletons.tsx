"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Skeleton } from "@/components/states";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/*
 * Loading shapes. Each screen is described by the parts it really has, so what arrives lands where its
 * placeholder was. A new screen gets its own line in SCREENS.
 */

const many = (n: number) => Array.from({ length: n }, (_, i) => i);
const Line = ({ w, h = "h-4" }: { w: string; h?: string }) => <Skeleton className={cn(h, w, "max-w-full")} />;
const Btn = ({ w = "w-28" }: { w?: string }) => <Skeleton className={cn("h-11 shrink-0 rounded-full", w)} />;
const Badge = () => <Skeleton className="h-6 w-20 shrink-0 rounded-full" />;
const Input = () => <Skeleton className="h-11 rounded-[12px]" />;
const Field = () => <div className="space-y-2"><Line w="w-24" h="h-3.5" /><Input /></div>;

/** Breadcrumb, title and the main button. */
function Head({ crumbs, action }: { crumbs?: boolean; action?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
      <div className="space-y-2.5">
        {crumbs && <Line w="w-36" h="h-3" />}
        <Line w="w-56" h="h-9" />
      </div>
      {action && <Btn w="w-40" />}
    </div>
  );
}

const PARTS = {
  steps: () => <Skeleton className="h-[3.25rem] rounded-full" />,
  tabs: () => <div className="flex gap-2 overflow-hidden">{many(3).map((i) => <Btn key={i} />)}</div>,
  search: () => <Skeleton className="h-12 rounded-[14px]" />,
  filters: () => (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{many(4).map((i) => <Input key={i} />)}</div>
  ),
  stats: () => (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {many(4).map((i) => <Card key={i} className="space-y-3 p-5"><Line w="w-20" h="h-3.5" /><Line w="w-14" h="h-9" /></Card>)}
    </div>
  ),
  table: () => (
    <Card className="overflow-hidden">
      <div className="flex gap-6 border-b border-border px-5 py-3.5">{["w-16", "w-40", "w-24", "w-20"].map((w) => <Line key={w} w={w} h="h-3" />)}</div>
      {many(7).map((i) => (
        <div key={i} className="flex items-center gap-6 border-b border-border px-5 py-3.5 last:border-0">
          <Line w="w-16" /><Line w={i % 2 ? "w-44" : "w-56"} /><div className="hidden flex-1 sm:block"><Line w="w-24" /></div><Badge />
        </div>
      ))}
    </Card>
  ),
  list: () => (
    <Card className="overflow-hidden">
      {many(5).map((i) => (
        <div key={i} className="flex items-center gap-4 border-b border-border px-5 py-3.5 last:border-0">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2"><Line w={i % 2 ? "w-48" : "w-64"} /><Line w="w-32" h="h-3" /></div>
          <Badge />
        </div>
      ))}
    </Card>
  ),
  cards: () => (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {many(6).map((i) => (
        <Card key={i} className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-3"><Line w="w-32" h="h-5" /><Badge /></div>
          <Line w="w-full" h="h-3.5" /><Line w="w-2/3" h="h-3.5" />
          <div className="flex gap-2 pt-1"><Btn w="w-24" /><Btn w="w-20" /></div>
        </Card>
      ))}
    </div>
  ),
  form: () => (
    <Card className="space-y-4 p-5">
      <div className="flex items-center gap-3"><Skeleton className="size-7 rounded-full" /><Line w="w-40" h="h-5" /></div>
      <div className="grid gap-4 sm:grid-cols-2">{many(6).map((i) => <Field key={i} />)}</div>
      <div className="flex justify-end gap-2 pt-1"><Btn w="w-24" /><Btn /></div>
    </Card>
  ),
  /** The current edition: year and badge, facts, stage chips, buttons. */
  edition: () => (
    <Card className="space-y-5 p-6 sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-3"><div className="flex items-center gap-3"><Line w="w-20" h="h-8" /><Badge /></div><Line w="w-72" h="h-5" /><Line w="w-48" h="h-3.5" /><Line w="w-40" h="h-3.5" /></div>
        <Btn w="w-20" />
      </div>
      <div className="flex flex-wrap gap-2">{many(6).map((i) => <Badge key={i} />)}</div>
      <div className="flex gap-2"><Btn w="w-36" /><Btn w="w-44" /></div>
    </Card>
  ),
  /** A rounds-by-time board: a column per room. */
  board: () => (
    <div className="grid gap-4 md:grid-cols-3">
      {many(3).map((i) => <Card key={i} className="space-y-3 p-4"><Line w="w-24" h="h-5" />{many(3).map((j) => <Skeleton key={j} className="h-20 rounded-[14px]" />)}</Card>)}
    </div>
  ),
  profile: () => (
    <Card className="flex items-center gap-4 p-5">
      <Skeleton className="size-16 shrink-0 rounded-full" />
      <div className="flex-1 space-y-2"><Line w="w-56" h="h-6" /><Line w="w-40" h="h-3.5" /></div>
      <Btn w="w-24" />
    </Card>
  ),
  document: () => (
    <Card className="mx-auto w-full max-w-xl space-y-4 p-6">
      <Line w="w-40" h="h-6" /><Line w="w-full" /><Line w="w-5/6" /><Line w="w-2/3" />
      <Skeleton className="h-40 rounded-[14px]" />
      <div className="flex justify-end"><Btn /></div>
    </Card>
  ),
};

type Part = keyof typeof PARTS;
/** `own`: the screen's title arrives with its data, so the placeholder includes it even inside a page. */
type Screen = { parts: Part[]; crumbs?: boolean; action?: boolean; own?: boolean; narrow?: string };

const SCREENS: Record<string, Screen> = {
  "/setup/edition": { parts: ["edition", "list"], action: true, narrow: "mac-page mx-auto max-w-5xl" },
  "/setup/edition/new": { parts: ["steps", "form"], crumbs: true, narrow: "mac-page mx-auto max-w-3xl" },
  "/setup/categories": { parts: ["table"], crumbs: true, action: true },
  "/setup/events": { parts: ["cards"], crumbs: true },
  "/setup/schemes": { parts: ["cards"], crumbs: true, action: true },
  "/setup/schemes/new": { parts: ["form", "table"], crumbs: true },
  "/setup/schemes/edit": { parts: ["form", "table"], crumbs: true, own: true },
  "/setup/rooms": { parts: ["table"], crumbs: true },
  "/setup/mark-sheet": { parts: ["form", "document"] },
  "/setup/templates": { parts: ["cards"] },
  "/setup/templates/edit": { parts: ["form", "document"], own: true },
  "/registration/register": { parts: ["search", "form"] },
  "/registration/entries": { parts: ["filters", "table"], action: true, own: true },
  "/registration/people": { parts: ["search", "list"] },
  "/registration/people/view": { parts: ["profile", "table"], crumbs: true, own: true },
  "/registration/people/merge": { parts: ["search", "form"], crumbs: true },
  "/registration/import": { parts: ["steps", "document", "list"], crumbs: true },
  "/registration/slip": { parts: ["document"], own: true },
  "/competition/planning": { parts: ["stats", "table"] },
  "/competition/planning/competition": { parts: ["stats", "form", "board"], crumbs: true, own: true },
  "/competition/rounds": { parts: ["filters", "table"] },
  "/competition/seating": { parts: ["filters", "board"] },
  "/competition/timetable": { parts: ["tabs", "board"] },
  "/competition/judges": { parts: ["tabs", "cards"] },
  "/competition/judges/card": { parts: ["document"], own: true },
  "/competition/print": { parts: ["filters", "cards"], crumbs: true },
  "/competition/marks": { parts: ["tabs", "table"], crumbs: true, own: true },
  "/results": { parts: ["filters", "cards"] },
  "/results/competition": { parts: ["tabs", "table"], crumbs: true, action: true, own: true },
  "/certificates": { parts: ["tabs", "form"] },
  "/admin/users": { parts: ["list"], action: true, own: true },
  "/admin/audit": { parts: ["filters", "list"] },
  "/admin/export": { parts: ["cards"] },
  "/admin/settings": { parts: ["form", "form"] },
  "/judge/rounds": { parts: ["cards"], own: true },
  "/judge/rounds/marking": { parts: ["tabs", "form"], own: true },
  "/verify": { parts: ["document"], own: true },
  "/public/results": { parts: ["cards"], own: true },
  "/board": { parts: ["stats", "cards"], own: true },
  "/print/view": { parts: ["document"], own: true },
};
const OTHER: Screen = { parts: ["list"] };

/** `whole`: nothing of the page is on screen yet, so the title needs a placeholder too. */
export function PageSkeleton({ whole }: { whole?: boolean }) {
  const path = usePathname().replace(/(.)\/$/, "$1");
  const screen = SCREENS[path] ?? OTHER;
  return (
    <div className={cn("space-y-5", screen.narrow)} aria-busy="true">
      {(whole || screen.own) && <Head crumbs={screen.crumbs} action={screen.action} />}
      {screen.parts.map((name, i) => {
        const Shape = PARTS[name];
        return <Shape key={i} />;
      })}
    </div>
  );
}

/** Before we know who is signed in: the sidebar, the top bar and the page, all in outline. */
export function ShellSkeleton() {
  // The chosen theme, before the shell itself is up, so a dark screen does not flash light.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("cm_theme");
      document.documentElement.dataset.theme = saved ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    } catch {}
  }, []);
  return (
    <div className="mac-shell h-app flex bg-background md:gap-3 md:p-3" aria-busy="true">
      <div className="mac-pane hidden w-[264px] shrink-0 flex-col gap-3 rounded-[24px] p-4 md:flex">
        <div className="flex items-center gap-3 pb-3"><Skeleton className="size-9 rounded-[11px]" /><Line w="w-36" /></div>
        {many(10).map((i) => <div key={i} className="flex items-center gap-3 py-1"><Skeleton className="size-7 rounded-[8px]" /><Line w={i % 3 ? "w-28" : "w-36"} h="h-3.5" /></div>)}
      </div>
      <div className="flex min-w-0 flex-1 flex-col md:gap-3">
        <div className="flex h-16 shrink-0 items-center gap-3 px-4 md:px-0">
          <Skeleton className="h-12 w-72 max-w-[50vw] rounded-full" />
          <div className="hidden flex-1 sm:block" />
          <Skeleton className="hidden h-12 w-64 rounded-full min-[1400px]:block" />
          <div className="flex-1" />
          <Skeleton className="size-12 shrink-0 rounded-full min-[1400px]:hidden" />
          <Skeleton className="hidden size-12 shrink-0 rounded-full sm:block 2xl:w-24" />
          <Skeleton className="hidden h-12 w-32 shrink-0 rounded-full sm:block" />
          <Skeleton className="hidden size-12 shrink-0 rounded-full sm:block" />
          <Skeleton className="hidden size-12 shrink-0 rounded-full sm:block" />
        </div>
        <div className="min-h-0 flex-1 overflow-hidden"><div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 sm:py-5"><PageSkeleton whole /></div></div>
      </div>
    </div>
  );
}
