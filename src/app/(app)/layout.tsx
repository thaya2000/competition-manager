import { getLocale } from "next-intl/server";
import { AppShell } from "@/components/shell/app-shell";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { currentEdition } from "@/lib/edition";
import { localized } from "@/lib/i18n/localized";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const locale = await getLocale();
  const [editions, current] = await Promise.all([db.edition.findMany({ orderBy: { year: "desc" } }), currentEdition()]);
  return (
    <AppShell
      user={{ name: user.name, role: user.role }}
      locale={locale}
      editions={editions.map((e) => ({ id: e.id, label: `${e.year} · ${localized(locale, e.name, e.nameTa)}` }))}
      currentEditionId={current?.id ?? null}
    >
      {children}
    </AppShell>
  );
}
