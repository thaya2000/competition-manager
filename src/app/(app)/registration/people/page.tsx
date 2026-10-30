import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { UserPlus, Users } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { PeopleSearch } from "@/components/entries/people-search";
import { Pager } from "@/components/entries/pager";
import { requireUser } from "@/lib/auth/session";
import { listPeople } from "@/server/queries/people";

export default async function PeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const t = await getTranslations("entries.people");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim().slice(0, 100) ?? "";
  const page = Math.max(1, parseInt((Array.isArray(sp.page) ? sp.page[0] : sp.page) ?? "1", 10) || 1);

  let data: Awaited<ReturnType<typeof listPeople>>;
  try {
    data = await listPeople(q, page);
  } catch {
    return (
      <>
        <PageHeader title={t("title")} />
        <ErrorState title={t("error.title")} description={t("error.desc")} action={<Button asChild><Link href="/registration/people">{tc("tryAgain")}</Link></Button>} />
      </>
    );
  }

  const nameOf = (p: (typeof data.rows)[number]) => ({
    main: `${p.firstName} ${p.lastName}`,
    alt: p.firstNameTa || p.lastNameTa ? `${p.firstNameTa ?? ""} ${p.lastNameTa ?? ""}`.trim() : null,
  });

  return (
    <>
      <PageHeader
        title={t("title")}
        description={`${t("count", { count: data.total })}. ${t("description")}`}
        actions={<Button asChild className="min-h-11"><Link href="/registration/register"><UserPlus aria-hidden />{t("empty.action")}</Link></Button>}
      />
      <PeopleSearch />
      {data.rows.length === 0 ? (
        q ? (
          <EmptyState icon={<Users />} title={t("empty.filteredTitle")} description={t("empty.filteredDesc")} />
        ) : (
          <EmptyState icon={<Users />} title={t("empty.title")} description={t("empty.desc")} actions={<Button asChild><Link href="/registration/register"><UserPlus aria-hidden />{t("empty.action")}</Link></Button>} />
        )
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-[12px] border border-border bg-card shadow-sm md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-background text-xs uppercase tracking-wide text-muted">
                <tr>
                  {(["name", "personCode", "dob", "phone", "lastSchool", "years"] as const).map((k) => <th key={k} className="px-3 py-3 font-medium">{t(k)}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((p) => {
                  const n = nameOf(p);
                  return (
                    <tr key={p.id} className="relative border-b border-border last:border-0 [@media(hover:hover)]:hover:bg-primary-soft">
                      <td className="px-3 py-3">
                        <Link href={`/registration/people/${p.id}`} className="font-medium after:absolute after:inset-0 after:content-['']">{n.main}</Link>
                        {n.alt && <div lang="ta" className="text-xs text-muted">{n.alt}</div>}
                      </td>
                      <td className="nums whitespace-nowrap px-3 py-3">{p.personCode}</td>
                      <td className="nums whitespace-nowrap px-3 py-3">{p.dateOfBirth}</td>
                      <td className="nums whitespace-nowrap px-3 py-3">{p.phone ?? "-"}</td>
                      <td className="max-w-56 px-3 py-3">{p.lastSchool ?? "-"}</td>
                      <td className="nums px-3 py-3">{p.years.length ? p.years.join(", ") : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="space-y-2 md:hidden">
            {data.rows.map((p) => {
              const n = nameOf(p);
              return (
                <li key={p.id}>
                  <Link href={`/registration/people/${p.id}`} className="press block min-h-11 rounded-[12px] border border-border bg-card p-3 shadow-sm">
                    <div className="break-words font-medium">{n.main}</div>
                    {n.alt && <div lang="ta" className="text-xs text-muted">{n.alt}</div>}
                    <div className="nums mt-1 text-sm text-primary">{p.personCode}</div>
                    <div className="mt-1 text-sm text-muted">{p.lastSchool ?? "-"}</div>
                    <div className="nums mt-1 text-xs text-muted">{t("dob")}: {p.dateOfBirth}{p.phone ? ` · ${p.phone}` : ""}</div>
                    {p.years.length > 0 && <div className="nums mt-1 text-xs text-muted">{t("years")}: {p.years.join(", ")}</div>}
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pager page={page} pageCount={data.pageCount} params={{ q }} base="/registration/people" />
          <p className="mt-4 text-xs text-muted">{t("private")}</p>
        </>
      )}
    </>
  );
}
