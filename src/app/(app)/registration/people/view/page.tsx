"use client";

import Link from "next/link";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { GitMerge, History, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PersonEdit } from "@/components/entries/person-edit";
import { PersonTimeline } from "@/components/entries/person-timeline";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { can, type Role } from "@/lib/auth/permissions";
import type { PersonProfile } from "@/lib/api/registration-types";
import { withQueryId } from "@/components/with-query-id";

function Profile({ p, role }: { p: PersonProfile; role: Role }) {
  const t = useTranslations("entries.profile");
  const tamil = [p.firstNameTa, p.lastNameTa].filter(Boolean).join(" ");
  const none = t("none");
  const rows: [string, string | null, boolean?][] = [
    [t("dob"), p.dateOfBirth, true],
    [t("phone"), p.phone, true],
    [t("email"), p.email],
    [t("guardian"), p.guardianName],
    [t("guardianPhone"), p.guardianPhone, true],
    [t("address"), p.address],
    [t("notes"), p.notes],
  ];

  return (
    <>
      <PageHeader
        crumbs={[{ label: t("back"), href: "/registration/people" }, { label: p.personCode }]}
        title={`${p.firstName} ${p.lastName}`}
        description={tamil || undefined}
        actions={
          <>
            {can({ role }, "users.manage") && <Button variant="secondary" asChild className="min-h-11"><Link href={`/registration/people/merge?remove=${p.id}`}><GitMerge aria-hidden />{t("merge")}</Link></Button>}
            <PersonEdit person={{ id: p.id, firstName: p.firstName, lastName: p.lastName, firstNameTa: p.firstNameTa, lastNameTa: p.lastNameTa, dateOfBirth: p.dateOfBirth, phone: p.phone, email: p.email, address: p.address, guardianName: p.guardianName, guardianPhone: p.guardianPhone, notes: p.notes }} />
            <Button asChild className="min-h-11"><Link href={`/registration/register?person=${p.id}`}><UserPlus aria-hidden />{t("registerNow")}</Link></Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <Card className="h-fit p-5">
          <h2 className="mb-3 text-base font-semibold">{t("details")}</h2>
          <dl className="space-y-3 text-sm">
            <div><dt className="text-xs text-muted">{t("tamilNames")}</dt><dd lang="ta" className="font-medium">{tamil || none}</dd></div>
            {rows.map(([label, value, mono]) => (
              <div key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className={`break-words font-medium ${mono ? "nums" : ""}`}>{value || none}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <section aria-labelledby="timeline-h">
          <h2 id="timeline-h" className="mb-3 text-base font-semibold">{t("timeline")}</h2>
          {p.entries.length === 0 ? (
            <EmptyState
              icon={<History />}
              title={t("timelineEmpty")}
              description={t("timelineEmptyDesc")}
              actions={<Button asChild><Link href={`/registration/register?person=${p.id}`}><UserPlus aria-hidden />{t("registerNow")}</Link></Button>}
            />
          ) : (
            <PersonTimeline entries={p.entries} />
          )}
        </section>
      </div>
    </>
  );
}

function Person({ id, role }: { id: string; role: Role }) {
  const query = useApi<PersonProfile>(`/api/people/get-person-profile?id=${encodeURIComponent(id)}`);
  return (
    <Loaded query={query}>
      {(p) => {
        if (!p) notFound();
        return <Profile p={p} role={role} />;
      }}
    </Loaded>
  );
}

function PersonPage({ id }: { id: string }) {
  return <StaffPage need="registration.write">{({ role }) => <Person id={decodeURIComponent(id)} role={role} />}</StaffPage>;
}

export default withQueryId(PersonPage);
