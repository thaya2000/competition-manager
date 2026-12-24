"use client";

import { useState } from "react";
import { KeyRound, Pencil, Plus, Power, ShieldCheck, UserCheck } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/states";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
import type { UserRow } from "@/lib/api/admin";
import { UserDialogs, type Dialog } from "./user-forms";

const ROLE_TONE = { ADMIN: "bg-primary-soft text-primary", ORGANIZER: "bg-info-soft text-info", DATA_ENTRY: "bg-border/60 text-muted" } as const;

export function UsersManager({ users, currentUserId }: { users: UserRow[]; currentUserId: string }) {
  const t = useTranslations("admin.users");
  const tr = useTranslations("common.roles");
  const f = useFormatter();
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const rowActions = (u: UserRow) => (
    <div className="flex flex-wrap gap-1">
      <Button variant="ghost" size="sm" className="h-11 min-w-11" onClick={() => setDialog({ kind: "edit", user: u })} aria-label={`${t("edit")}: ${u.name}`}><Pencil aria-hidden /><span className="hidden xl:inline">{t("edit")}</span></Button>
      <Button variant="ghost" size="sm" className="h-11 min-w-11" onClick={() => setDialog({ kind: "reset", user: u })} aria-label={`${t("resetPassword")}: ${u.name}`}><KeyRound aria-hidden /><span className="hidden xl:inline">{t("resetPassword")}</span></Button>
      {u.id !== currentUserId && (
        <Button variant="ghost" size="sm" className={cn("h-11 min-w-11", u.active && "text-danger")} onClick={() => setDialog({ kind: "active", user: u, active: !u.active })} aria-label={`${u.active ? t("deactivate") : t("reactivate")}: ${u.name}`}>
          {u.active ? <Power aria-hidden /> : <UserCheck aria-hidden />}<span className="hidden xl:inline">{u.active ? t("deactivate") : t("reactivate")}</span>
        </Button>
      )}
    </div>
  );
  const status = (u: UserRow) => (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium", u.active ? "bg-success-soft text-success" : "bg-border/60 text-muted")}>
      <span className={cn("size-1.5 rounded-full", u.active ? "bg-success" : "bg-muted")} aria-hidden />{u.active ? t("active") : t("inactive")}
    </span>
  );
  const role = (u: UserRow) => <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", ROLE_TONE[u.role])}>{tr(u.role)}</span>;
  const last = (u: UserRow) => (u.lastLoginAt ? f.dateTime(new Date(u.lastLoginAt), { dateStyle: "medium", timeStyle: "short" }) : t("never"));
  const lang = (u: UserRow) => (u.locale === "ta" ? "தமிழ்" : "English");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<Button size="lg" className="h-11" onClick={() => setDialog({ kind: "create" })}><Plus aria-hidden />{t("add")}</Button>} />
      {users.length === 0 ? (
        <EmptyState icon={<ShieldCheck />} title={t("empty")} description={t("emptyDesc")} actions={<Button onClick={() => setDialog({ kind: "create" })}><Plus aria-hidden />{t("add")}</Button>} />
      ) : (
        <>
          <ul className="space-y-3 md:hidden">
            {users.map((u) => (
              <li key={u.id}>
                <Card className={cn("p-4", !u.active && "opacity-75")}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{u.name}{u.id === currentUserId && <span className="ml-2 text-xs font-normal text-muted">({t("you")})</span>}</p>
                      <p className="break-all text-sm text-muted">{u.email}</p>
                    </div>
                    {status(u)}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">{role(u)}<span>{lang(u)}</span><span>, {last(u)}</span></div>
                  <div className="-mb-1 mt-2">{rowActions(u)}</div>
                </Card>
              </li>
            ))}
          </ul>
          <Card className="hidden overflow-hidden md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-background text-left text-xs uppercase tracking-wide text-muted">
                <tr>{[t("name"), t("role"), t("language"), t("lastLogin"), ""].map((h, i) => <th key={i} scope="col" className="px-4 py-3 font-medium">{h || <span className="sr-only">{t("actions")}</span>}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map((u) => (
                  <tr key={u.id} className={cn(!u.active && "opacity-75")}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{u.name}{u.id === currentUserId && <span className="ml-2 text-xs font-normal text-muted">({t("you")})</span>}</p>
                      <p className="break-all text-muted">{u.email}</p>
                    </td>
                    <td className="px-4 py-3"><div className="flex flex-col items-start gap-1">{role(u)}{status(u)}</div></td>
                    <td className="px-4 py-3">{lang(u)}</td>
                    <td className="nums px-4 py-3 text-muted">{last(u)}</td>
                    <td className="px-2 py-2">{rowActions(u)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
      <UserDialogs dialog={dialog} onClose={() => setDialog(null)} />
    </>
  );
}
