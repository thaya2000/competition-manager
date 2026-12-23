"use client";

import { useState, useTransition } from "react";
import { Eye, EyeOff, Wand2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { createUser, resetUserPassword, setUserActive, updateUser } from "@/lib/api/admin";
import type { UserRow } from "@/lib/api/admin";
import { generatePassword } from "@/lib/password";
import { Dialog } from "@/components/ui/dialog";

export type Dialog =
  | { kind: "create" }
  | { kind: "edit"; user: UserRow }
  | { kind: "reset"; user: UserRow }
  | { kind: "active"; user: UserRow; active: boolean };

const ROLES = ["ADMIN", "ORGANIZER", "DATA_ENTRY"] as const;

function PasswordField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const t = useTranslations("admin.users");
  const [show, setShow] = useState(false);
  return (
    <Field label={label} htmlFor={id} required hint={t("passwordHint")}>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" autoCapitalize="none" spellCheck={false} className="h-11 pr-11 font-mono text-base" />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? t("hide") : t("show")} className="press absolute right-0 top-0 flex size-11 items-center justify-center text-muted">{show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}</button>
        </div>
        <Button type="button" variant="secondary" className="h-11" onClick={() => { onChange(generatePassword()); setShow(true); }}><Wand2 aria-hidden />{t("generate")}</Button>
      </div>
    </Field>
  );
}

export function UserDialogs({ dialog, onClose }: { dialog: Dialog | null; onClose: () => void }) {
  const t = useTranslations("admin.users");
  const tr = useTranslations("common.roles");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState("");

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setError(null);
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) { setPw(""); onClose(); } else setError(r.error);
      } catch { setError("generic"); }
    });
  };
  const err = error ? t(`errors.${error}` as "errors.generic") : undefined;
  const close = () => { setError(null); setPw(""); onClose(); };
  const d = dialog;

  const title = !d ? "" : d.kind === "create" ? t("createTitle") : d.kind === "edit" ? t("editTitle") : d.kind === "reset" ? t("resetTitle")
    : d.active ? t("reactivateTitle", { name: d.user.name }) : t("deactivateTitle", { name: d.user.name });
  const desc = !d ? undefined : d.kind === "reset" ? t("resetDesc", { name: d.user.name }) : d.kind === "active" ? (d.active ? t("reactivateDesc") : t("deactivateDesc")) : undefined;

  return (
    <Dialog open={!!d} onOpenChange={(o) => { if (!o) close(); }} title={title} description={desc}>
      {d && (d.kind === "create" || d.kind === "edit") && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const base = { name: String(fd.get("name")), role: String(fd.get("role")), locale: String(fd.get("locale")) };
            run(() => d.kind === "create"
              ? createUser({ ...base, email: String(fd.get("email")), password: pw })
              : updateUser({ ...base, id: d.user.id }));
          }}
        >
          <Field label={t("name")} htmlFor="u-name" required><Input id="u-name" name="name" required defaultValue={d.kind === "edit" ? d.user.name : ""} autoComplete="off" className="h-11" /></Field>
          {d.kind === "create" && <Field label={t("email")} htmlFor="u-email" required><Input id="u-email" name="email" type="email" inputMode="email" required autoCapitalize="none" autoComplete="off" className="h-11" /></Field>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("role")} htmlFor="u-role">
              <Select id="u-role" name="role" defaultValue={d.kind === "edit" ? d.user.role : "DATA_ENTRY"} className="h-11">{ROLES.map((r) => <option key={r} value={r}>{tr(r)}</option>)}</Select>
            </Field>
            <Field label={t("language")} htmlFor="u-locale">
              <Select id="u-locale" name="locale" defaultValue={d.kind === "edit" ? d.user.locale : "en"} className="h-11"><option value="en">English</option><option value="ta">தமிழ்</option></Select>
            </Field>
          </div>
          {d.kind === "create" && <PasswordField id="u-pw" label={t("tempPassword")} value={pw} onChange={setPw} />}
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <div className="mac-actions flex justify-end gap-2">
            <Button type="button" variant="ghost" className="h-11" onClick={close}>{t("cancel")}</Button>
            <Button type="submit" className="h-11" loading={pending} disabled={d.kind === "create" && pw.length < 10}>{d.kind === "create" ? t("create") : t("saveChanges")}</Button>
          </div>
        </form>
      )}
      {d && d.kind === "reset" && (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => resetUserPassword({ id: d.user.id, password: pw })); }}>
          <PasswordField id="r-pw" label={t("newPassword")} value={pw} onChange={setPw} />
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <div className="mac-actions flex justify-end gap-2">
            <Button type="button" variant="ghost" className="h-11" onClick={close}>{t("cancel")}</Button>
            <Button type="submit" className="h-11" loading={pending} disabled={pw.length < 10}>{t("resetPassword")}</Button>
          </div>
        </form>
      )}
      {d && d.kind === "active" && (
        <div className="space-y-4">
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <div className="mac-actions flex justify-end gap-2">
            <Button type="button" variant="ghost" className="h-11" onClick={close}>{t("cancel")}</Button>
            <Button type="button" className="h-11" variant={d.active ? "primary" : "danger"} loading={pending} onClick={() => run(() => setUserActive({ id: d.user.id, active: d.active }))}>{d.active ? t("reactivate") : t("deactivate")}</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
