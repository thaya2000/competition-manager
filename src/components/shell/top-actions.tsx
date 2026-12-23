"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import * as P from "@radix-ui/react-popover";
import { useTranslations } from "next-intl";
import { CalendarPlus, ChevronDown, FileUp, LogOut, Maximize, Minimize, Monitor, Moon, Plus, Sun, UserPlus, UserRound, WifiOff } from "lucide-react";
import { can, type Action, type Role } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import "../ui/overlay.css";

export type Theme = "light" | "dark" | "auto";

const row = "press flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2.5 text-sm font-medium [@media(hover:hover)]:hover:bg-primary-soft";
const panel = "ov-menu ov-glass z-[60] w-64 p-1.5 text-foreground";

/** The things most often made, one tap from any page. */
export function QuickAdd({ role }: { role: Role }) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const all: { label: string; href: string; icon: typeof Plus; needs: Action }[] = [
    { label: t("nav.register"), href: "/registration/register", icon: UserPlus, needs: "registration.write" },
    { label: t("nav.import"), href: "/registration/import", icon: FileUp, needs: "registration.write" },
    { label: t("shell.newEdition"), href: "/setup/edition/new", icon: CalendarPlus, needs: "setup.manage" },
  ];
  const items = all.filter((i) => can({ role }, i.needs));
  if (items.length === 0) return null;
  return (
    <P.Root open={open} onOpenChange={setOpen}>
      <P.Trigger asChild>
        <button className="mac-add press flex size-12 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold 2xl:w-auto 2xl:px-5" aria-label={t("shell.new")}>
          <Plus className="size-[18px]" aria-hidden /><span className="hidden 2xl:inline">{t("shell.new")}</span>
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content align="end" sideOffset={8} collisionPadding={8} className={panel}>
          {items.map((i) => (
            <Link key={i.href} href={i.href} onClick={() => setOpen(false)} className={row}>
              <i.icon className="size-[18px] text-primary" aria-hidden />{i.label}
            </Link>
          ))}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

/** Light, dark, or whatever the device is set to. */
export function ThemeSwitch({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const t = useTranslations("common.shell");
  const choices = [["light", Sun, t("themeLight")], ["dark", Moon, t("themeDark")], ["auto", Monitor, t("themeAuto")]] as const;
  return (
    <div role="group" aria-label={t("theme")} className="flex gap-1 rounded-full bg-border/40 p-1">
      {choices.map(([value, Icon, label]) => (
        <button key={value} aria-pressed={theme === value} onClick={() => onChange(value)} className="mac-seg press flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold">
          <Icon className="size-4" aria-hidden />{label}
        </button>
      ))}
    </div>
  );
}

const never = () => () => {};

export function AccountMenu({ user, theme, onTheme, onSignOut }: { user: { name: string; role: Role }; theme: Theme; onTheme: (t: Theme) => void; onSignOut: () => void }) {
  const t = useTranslations("common");
  const [full, setFull] = useState(false);
  const canFull = useSyncExternalStore(never, () => document.fullscreenEnabled, () => false);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFull = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  const avatar = <span className="mac-crest flex size-9 shrink-0 items-center justify-center rounded-full" aria-hidden><UserRound className="size-[18px]" /></span>;
  return (
    <P.Root>
      <P.Trigger asChild>
        <button className="mac-control press flex h-12 shrink-0 items-center gap-1.5 pl-1.5 pr-2.5" aria-label={t("shell.account")} title={user.name}>
          {avatar}<ChevronDown className="size-4 text-muted" aria-hidden />
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content align="end" sideOffset={8} collisionPadding={8} className={panel}>
          <div className="flex items-center gap-3 px-2.5 pb-3 pt-2">
            {avatar}
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="text-xs text-muted">{t(`roles.${user.role}`)}</p>
            </div>
          </div>
          <ThemeSwitch theme={theme} onChange={onTheme} />
          <div className="mt-1.5 border-t border-border pt-1.5">
            {canFull && (
              <button onClick={toggleFull} className={row}>
                {full ? <Minimize className="size-[18px] text-primary" aria-hidden /> : <Maximize className="size-[18px] text-primary" aria-hidden />}
                {full ? t("shell.exitFullScreen") : t("shell.fullScreen")}
              </button>
            )}
            <button onClick={onSignOut} className={cn(row, "text-danger")}><LogOut className="size-[18px]" aria-hidden />{t("shell.signOut")}</button>
          </div>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

const watchOnline = (tell: () => void) => {
  window.addEventListener("online", tell);
  window.addEventListener("offline", tell);
  return () => { window.removeEventListener("online", tell); window.removeEventListener("offline", tell); };
};

/** Says so when the internet drops, before someone types marks that cannot be saved. */
export function Offline() {
  const t = useTranslations("common.shell");
  const online = useSyncExternalStore(watchOnline, () => navigator.onLine, () => true);
  return (
    <div role="status" className="shrink-0 empty:sr-only">
      {!online && (
        <span className="flex h-10 items-center gap-2 rounded-full border border-danger bg-card px-3 text-sm font-semibold text-danger">
          <WifiOff className="size-4" aria-hidden /><span className="sr-only sm:not-sr-only">{t("offline")}</span>
        </span>
      )}
    </div>
  );
}
