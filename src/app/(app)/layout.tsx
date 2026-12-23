"use client";

import { editionLabel } from "@/domain/editionLabel";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { ShellSkeleton } from "@/components/skeletons";
import { AppShell } from "@/components/shell/app-shell";
import { Loaded, useApi } from "@/components/setup/staff-page";
import type { EditionRow } from "@/lib/api/setup-types";
import type { Role } from "@/lib/auth/permissions";
import { localized } from "@/lib/i18n/localized";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const locale = useLocale();
  const session = useApi<{ user: { name: string; email: string; role: Role } | null }>("/api/auth/session");
  const list = useApi<{ items: EditionRow[]; currentId: string | null }>(session.data?.user ? "/api/setup/list-editions" : null);
  const signedOut = session.data !== undefined && !session.data?.user;
  useEffect(() => {
    if (signedOut) router.replace("/login");
  }, [signedOut, router]);
  if (signedOut) return null;
  return (
    <Loaded query={session} skeleton={<ShellSkeleton />}>
      {(who) => (
        <Loaded query={list} skeleton={<ShellSkeleton />}>
          {(data) => (
            <AppShell
              user={{ name: who!.user!.name, email: who!.user!.email, role: who!.user!.role }}
              locale={locale}
              editions={(data?.items ?? []).map((e) => ({ id: e.id, label: editionLabel(e.year, localized(locale, e.name, e.nameTa)), logo: e.avatarUrl ?? e.logoUrl, portrait: !e.avatarUrl && !!e.memorialText }))}
              currentEditionId={data?.currentId ?? null}
            >
              {children}
            </AppShell>
          )}
        </Loaded>
      )}
    </Loaded>
  );
}
