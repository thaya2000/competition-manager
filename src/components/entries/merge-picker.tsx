"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { searchPeopleForMerge } from "@/lib/api/registration";
import type { PersonBrief } from "@/lib/api/registration-types";

type Hit = Awaited<ReturnType<typeof searchPeopleForMerge>>[number];

/** One slot of the merge tool: shows the chosen person or lets admin search for one. `param` is the URL key (keep | remove). */
export function MergePicker({ param, label, person, excludeId }: { param: "keep" | "remove"; label: string; person: PersonBrief | null; excludeId?: string }) {
  const t = useTranslations("entries.merge");
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) return;
    let live = true;
    const id = setTimeout(() => {
      setLoading(true);
      searchPeopleForMerge(q).then((r) => live && setHits(r)).catch(() => live && setHits([])).finally(() => live && setLoading(false));
    }, 250);
    return () => { live = false; clearTimeout(id); };
  }, [q]);

  const choose = (id: string) => {
    const next = new URLSearchParams(sp.toString());
    next.set(param, id);
    setEditing(false);
    setQ("");
    router.replace(`${pathname}?${next}`, { scroll: false });
  };

  const ready = q.trim().length >= 2;
  const showSearch = !person || editing;

  return (
    <Card className="p-4 sm:p-5">
      <h2 className="mb-3 text-sm font-semibold text-muted">{label}</h2>
      {person && !editing && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="break-words text-base font-semibold">{person.firstName} {person.lastName}</div>
            {(person.firstNameTa || person.lastNameTa) && <div lang="ta" className="text-sm text-muted">{[person.firstNameTa, person.lastNameTa].filter(Boolean).join(" ")}</div>}
            <div className="nums mt-1 text-sm text-muted">{person.personCode} · {person.dateOfBirth}</div>
            <div className="mt-1 text-sm">{t("entriesCount", { count: person.entryCount })}</div>
          </div>
          <Button variant="ghost" className="min-h-11" onClick={() => setEditing(true)}>{t("change")}</Button>
        </div>
      )}
      {showSearch && (
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input aria-label={label} className="h-11 pl-9 text-base" placeholder={t("searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
          </div>
          <div aria-live="polite" className="mt-2">
            {q.trim().length < 2 && <p className="text-xs text-muted">{t("searchHint")}</p>}
            {loading && <p className="text-xs text-muted">…</p>}
            {ready && hits && hits.length === 0 && !loading && <p className="text-sm text-muted">{t("noMatches")}</p>}
            {ready && hits && hits.length > 0 && (
              <ul className="divide-y divide-border rounded-[10px] border border-border">
                {hits.filter((h) => h.id !== excludeId).map((h) => (
                  <li key={h.id}>
                    <button type="button" onClick={() => choose(h.id)} className="press flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left [@media(hover:hover)]:hover:bg-primary-soft">
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-medium">{h.firstName} {h.lastName}</span>
                        <span className="nums block text-xs text-muted">{h.personCode} · {h.dateOfBirth} · {t("entriesCount", { count: h.entryCount })}</span>
                      </span>
                      <span className="text-sm font-medium text-primary">{t("choose")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
