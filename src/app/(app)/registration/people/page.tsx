"use client";

import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ArrowUpDown, Cake, CalendarDays, Hash, Phone, School, Search, UserPlus, UserRound, Users, X } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { DEFAULT_SIZE, PagingBar, readSize } from "@/components/entries/paging-bar";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import type { PersonRow } from "@/lib/api/registration-types";
import { cn } from "@/lib/utils";

type Data = { items: PersonRow[]; total: number; pageCount: number; options: { schools: string[]; years: number[] } };
const COLUMNS = ["name", "personCode", "dob", "phone", "lastSchool", "years"] as const;
const BASE = "/registration/people";
const COLUMN_ICONS = { name: UserRound, personCode: Hash, dob: Cake, phone: Phone, lastSchool: School, years: CalendarDays };
const TINTS = ["from-[#6d75f6] to-[#4338ca]", "from-[#38bdf8] to-[#0369a1]", "from-[#34d399] to-[#047857]", "from-[#fbbf24] to-[#b45309]", "from-[#f472b6] to-[#be185d]"];

function Avatar({ name }: { name: string }) {
  const tint = TINTS[[...name].reduce((n, c) => n + c.codePointAt(0)!, 0) % TINTS.length];
  return (
    <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold uppercase text-white shadow-sm", tint)}>
      {name.split(" ").slice(0, 2).map((w) => Array.from(w)[0]).join("")}
    </span>
  );
}

/** Once the header sticks, cut the table off at it, so nothing shows behind its rounded corners. */
function trimAtHeader(scroller: HTMLElement) {
  const card = scroller.querySelector<HTMLElement>("[data-table]");
  const th = card?.querySelector("th");
  if (!card || !th) return;
  const cut = th.getBoundingClientRect().top - card.getBoundingClientRect().top;
  card.style.clipPath = cut > 1 ? `inset(${cut}px 0 0 0 round 20px 20px 0 0)` : "";
}

const Years = ({ years }: { years: number[] }) =>
  years.length ? (
    <span className="flex flex-wrap gap-1">{years.map((y) => <span key={y} className="nums rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">{y}</span>)}</span>
  ) : <span className="text-muted">-</span>;

function People() {
  const t = useTranslations("entries.people");
  const te = useTranslations("entries");
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const size = readSize(sp.get("size"));
  const school = sp.get("school") ?? "";
  const year = sp.get("year") ?? "";
  const sort = COLUMNS.find((c) => c === sp.get("sort")) ?? "name";
  const desc = sp.get("dir") === "desc";
  const params: Record<string, string> = {
    q: (sp.get("q") ?? "").trim().slice(0, 100), school, year,
    sort: sort === "name" ? "" : sort, dir: desc ? "desc" : "", size: size === DEFAULT_SIZE ? "" : String(size),
  };
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  const list = useApi<Data>(`/api/people/list-people?page=${page}&pageSize=${size}&${query}`);

  // any change goes back to page 1
  const push = (patch: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    router.replace(`${BASE}?${next}`, { scroll: false });
  };
  const sortBy = (c: (typeof COLUMNS)[number]) => push({ sort: c === "name" ? "" : c, dir: c === sort && !desc ? "desc" : "" });
  const filtered = !!(params.q || school || year);
  const clear = () => { clearTimeout(timer.current); setQ(""); push({ q: "", school: "", year: "" }); };
  const register = <Button asChild className="min-h-11 rounded-full bg-gradient-to-br from-[#6d75f6] to-[#4338ca] px-5 text-white shadow-[0_10px_22px_-8px_rgb(67_56_202/0.7)]"><Link href="/registration/register"><UserPlus aria-hidden />{t("empty.action")}</Link></Button>;

  return (
    <Loaded query={list}>
      {(data) => {
        if (!data) return <EmptyState icon={<Users />} title={t("error.title")} />;
        const rows = data.items.map((p) => ({
          ...p,
          main: `${p.firstName} ${p.lastName}`,
          alt: p.firstNameTa || p.lastNameTa ? `${p.firstNameTa ?? ""} ${p.lastNameTa ?? ""}`.trim() : null,
          href: `${BASE}/view?id=${p.id}`,
        }));
        return (
          // the list scrolls; the paging bar stays at the bottom
          <div data-fill className="flex min-h-0 flex-1 flex-col gap-2">
            <div onScroll={(e) => trimAtHeader(e.currentTarget)} className="mac-scroll -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-1 [&>header]:mb-3">
              <PageHeader title={t("title")} description={`${t("count", { count: data.total })}. ${t("description")}`} actions={register} />

              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[20px] border border-border/60 bg-card p-2 shadow-[var(--shadow-md)]">
                <div className="relative min-w-60 flex-[2] basis-full sm:basis-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
                  <Input type="search" inputMode="search" aria-label={t("search")} placeholder={t("searchShort")} className="h-11 rounded-[10px] pl-9 text-base" value={q}
                    onChange={(e) => { const v = e.target.value; setQ(v); clearTimeout(timer.current); timer.current = setTimeout(() => push({ q: v.trim() }), 350); }} />
                </div>
                <div className="min-w-44 flex-1">
                  <Combobox id="people-school" slide icon={<School />} active={!!school} aria-label={t("lastSchool")} placeholder={te("filters.anySchool")} search={te("filters.schoolSearch")} value={school}
                    onChange={(v) => push({ school: v })}
                    options={[{ value: "", label: te("filters.anySchool") }, ...data.options.schools.map((x) => ({ value: x, label: x }))]} />
                </div>
                <div className="min-w-36 flex-1 sm:max-w-52">
                  <Combobox id="people-year" icon={<CalendarDays />} active={!!year} aria-label={t("years")} placeholder={t("anyYear")} value={year}
                    onChange={(v) => push({ year: v })}
                    options={[{ value: "", label: t("anyYear") }, ...data.options.years.map((y) => ({ value: String(y), label: String(y) }))]} />
                </div>
                {/* phones have no column headers to tap */}
                <div className="min-w-36 flex-1 md:hidden">
                  <Combobox id="people-sort" icon={<ArrowUpDown />} aria-label={t("sortBy")} placeholder={t("sortBy")} value={sort}
                    onChange={(v) => push({ sort: v === "name" ? "" : v, dir: "" })} options={COLUMNS.map((c) => ({ value: c, label: t(c) }))} />
                </div>
                {filtered && <Button variant="ghost" size="icon" className="size-11 rounded-full" aria-label={te("filters.clear")} title={te("filters.clear")} onClick={clear}><X aria-hidden /></Button>}
              </div>

              {rows.length === 0 ? (
                filtered ? (
                  <EmptyState icon={<Users />} title={t("empty.filteredTitle")} description={t("empty.filteredDesc")} actions={<Button variant="secondary" onClick={clear}>{te("filters.clear")}</Button>} />
                ) : (
                  <EmptyState icon={<Users />} title={t("empty.title")} description={t("empty.desc")} actions={register} />
                )
              ) : (
                <>
                  <div data-table className="hidden overflow-x-auto rounded-[20px] border border-border/60 bg-card shadow-[var(--shadow-md)] md:block xl:overflow-visible">
                    <table className="w-full text-left text-sm">
                      <thead className="text-[13px] text-white [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-gradient-to-b [&_th]:from-[#5d63ee] [&_th]:to-[#4338ca] [&_th]:shadow-[0_8px_16px_-10px_rgb(67_56_202/0.8)] [&_th:first-child]:rounded-tl-[20px] [&_th:last-child]:rounded-tr-[20px]">
                        <tr>
                          {COLUMNS.map((c) => {
                            const on = c === sort;
                            const Icon = !on ? ArrowUpDown : desc ? ArrowDown : ArrowUp;
                            const Kind = COLUMN_ICONS[c];
                            return (
                              <th key={c} aria-sort={on ? (desc ? "descending" : "ascending") : undefined} className="px-1.5 py-1.5">
                                <button type="button" onClick={() => sortBy(c)}
                                  className={cn("press flex min-h-11 items-center gap-2 whitespace-nowrap rounded-[12px] px-2 font-semibold tracking-wide transition-colors focus-visible:outline-white", on ? "bg-white text-[#4338ca] shadow-md" : "text-white [@media(hover:hover)]:hover:bg-white/15")}>
                                  <Kind className={cn("size-4", !on && "opacity-80")} aria-hidden />
                                  {t(c)}
                                  <Icon className={cn("size-3.5", !on && "opacity-60")} aria-hidden />
                                </button>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((p) => (
                          <tr key={p.id} className="relative border-b border-border last:border-0 [@media(hover:hover)]:hover:bg-primary-soft">
                            <td className="px-3 py-1.5">
                              <div className="flex items-center gap-3">
                                <Avatar name={p.main} />
                                <div>
                                  <Link href={p.href} className="font-semibold leading-tight after:absolute after:inset-0 after:content-['']">{p.main}</Link>
                                  {p.alt && <div lang="ta" className="text-xs text-muted">{p.alt}</div>}
                                </div>
                              </div>
                            </td>
                            <td className="nums whitespace-nowrap px-3 py-1.5 font-semibold text-primary">{p.personCode}</td>
                            <td className="nums whitespace-nowrap px-3 py-1.5">{p.dateOfBirth}</td>
                            <td className="nums whitespace-nowrap px-3 py-1.5">{p.phone ?? <span className="text-muted">-</span>}</td>
                            <td className="max-w-64 px-3 py-1.5 leading-snug">{p.lastSchool ?? <span className="text-muted">-</span>}</td>
                            <td className="px-3 py-1.5"><Years years={p.years} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul className="space-y-2 md:hidden">
                    {rows.map((p) => (
                      <li key={p.id}>
                        <Link href={p.href} className="press flex min-h-11 gap-3 rounded-[16px] border border-border bg-card p-3 shadow-sm">
                          <Avatar name={p.main} />
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-semibold">{p.main}</span>
                            {p.alt && <span lang="ta" className="block text-xs text-muted">{p.alt}</span>}
                            <span className="nums mt-1 block text-sm font-medium text-primary">{p.personCode}</span>
                            <span className="block text-sm text-muted">{p.lastSchool ?? "-"}</span>
                            <span className="nums mb-1 block text-xs text-muted">{t("dob")}: {p.dateOfBirth}{p.phone ? `, ${p.phone}` : ""}</span>
                            <Years years={p.years} />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            {rows.length > 0 && (
              <PagingBar size={size} onSize={(n) => push({ size: n === DEFAULT_SIZE ? "" : String(n) })} hint={t("private")} page={page} pageCount={data.pageCount} params={params} base={BASE}
                summary={t.rich("showing", { from: (page - 1) * size + 1, to: (page - 1) * size + rows.length, total: data.total, b: (c) => <b className="font-semibold text-foreground">{c}</b> })} />
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

export default function PeoplePage() {
  return <StaffPage need="registration.write">{() => <Suspense><People /></Suspense>}</StaffPage>;
}
