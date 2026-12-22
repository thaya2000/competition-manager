"use client";

import { useEffect } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PageSkeleton } from "@/components/skeletons";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api/client";
import type { EditionRow } from "@/lib/api/setup-types";
import { can, type Action, type Role } from "@/lib/auth/permissions";

export type Editions = { editions: EditionRow[]; edition: EditionRow | null; role: Role };

/** Loads one API resource. `null` means the server has no such thing; a `null` path loads nothing. */
export const useApi = <T,>(path: string | null, options?: { gcTime?: number }) =>
  useQuery({ queryKey: [path], queryFn: () => apiGet<T>(path!), enabled: path !== null, ...options });

/** Renders a query's data, with the loading and error states. */
export function Loaded<T>({ query, children, whole, skeleton }: { query: UseQueryResult<T>; children: (data: T) => React.ReactNode; whole?: boolean; skeleton?: React.ReactNode }) {
  const t = useTranslations("common");
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError)
    return <ErrorState title={t("somethingWrong")} description={t("somethingWrongDesc")} action={<Button onClick={() => query.refetch()} className="min-h-11">{t("tryAgain")}</Button>} />;
  return <>{skeleton ?? <PageSkeleton whole={whole} />}</>;
}

/** A page for users allowed to do `need`; others go to the dashboard. The API enforces the same rule. */
export function StaffPage({ need, children }: { need: Action; children: (data: Editions) => React.ReactNode }) {
  const router = useRouter();
  const session = useApi<{ user: { role: Role } | null }>("/api/auth/session");
  const list = useApi<{ items: EditionRow[]; currentId: string | null }>("/api/setup/list-editions");
  const denied = session.data !== undefined && !can(session.data?.user, need);
  useEffect(() => {
    if (denied) router.replace("/dashboard");
  }, [denied, router]);
  if (denied) return null;
  return (
    <Loaded query={session} whole>
      {(who) => (
        <Loaded query={list} whole>
          {(data) => children({ editions: data?.items ?? [], edition: data?.items.find((e) => e.id === data.currentId) ?? null, role: who!.user!.role })}
        </Loaded>
      )}
    </Loaded>
  );
}
