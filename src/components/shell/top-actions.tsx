"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import * as P from "@radix-ui/react-popover";
import { useTranslations } from "next-intl";
import { CalendarPlus, Check, FileUp, LogOut, Maximize, Minimize, Monitor, Moon, Plus, Sun, UserPlus, WifiOff } from "lucide-react";
import { can, type Action, type Role } from "@/lib/auth/permissions";
import { initials } from "@/domain/initials";
import { cn } from "@/lib/utils";
import "../ui/overlay.css";

export type Theme = "light" | "dark" | "auto";

const row = "press flex min-h-11 w-full items-center gap-3 rounded-[12px] px-2 text-sm font-medium [@media(hover:hover)]:hover:bg-primary-soft";
const panel = "ov-menu ov-glass z-[60] w-60 p-1.5 text-foreground";
/** Icons sit in a column as wide as the badge above them, so every line starts in the same place. */
const slot = "flex w-10 shrink-0 justify-center";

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
              <span className={slot}><i.icon className="size-[18px] text-primary" aria-hidden /></span>{i.label}
            </Link>
          ))}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

const THEMES = [["light", Sun, "themeLight"], ["dark", Moon, "themeDark"], ["auto", Monitor, "themeAuto"]] as const;

/** Light, dark, or whatever the device is set to, all three on show (the phone drawer). */
export function ThemeSwitch({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const t = useTranslations("common.shell");
  return (
    <div role="group" aria-label={t("theme")} className="flex gap-1 rounded-full bg-border/40 p-1">
      {THEMES.map(([value, Icon, label]) => (
        <button key={value} aria-pressed={theme === value} onClick={() => onChange(value)} className="mac-seg press flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold">
          <Icon className="size-4" aria-hidden />{t(label)}
        </button>
      ))}
    </div>
  );
}

/** The same choice as one round button in the top bar. Its icon shows what is chosen. */
export function ThemeButton({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const t = useTranslations("common.shell");
  const [open, setOpen] = useState(false);
  const Now = THEMES.find(([value]) => value === theme)![1];
  return (
    <P.Root open={open} onOpenChange={setOpen}>
      <P.Trigger asChild>
        <button className="mac-control press flex size-12 shrink-0 items-center justify-center" aria-label={t("theme")} title={t("theme")}>
          <Now key={theme} className={cn("mac-turn size-[19px]", theme === "light" ? "text-[#e0962a]" : "text-primary")} aria-hidden />
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content align="end" sideOffset={8} collisionPadding={8} className={cn(panel, "w-44")}>
          {THEMES.map(([value, Icon, label]) => (
            <button key={value} aria-pressed={theme === value} onClick={() => { onChange(value); setOpen(false); }} className={cn(row, theme === value && "bg-primary-soft text-primary")}>
              <span className={slot}><Icon className="size-[18px]" aria-hidden /></span>
              <span className="flex-1 text-left">{t(label)}</span>
              {theme === value && <Check className="mr-1 size-4" aria-hidden />}
            </button>
          ))}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

const never = () => () => {};

export function AccountMenu({ user, onSignOut }: { user: { name: string; email: string; role: Role }; onSignOut: () => void }) {
  const t = useTranslations("common");
  const [full, setFull] = useState(false);
  const canFull = useSyncExternalStore(never, () => document.fullscreenEnabled, () => false);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFull = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  return (
    <P.Root>
      <P.Trigger asChild>
        <button className="mac-control press flex size-12 shrink-0 items-center justify-center" aria-label={t("shell.account")} title={user.name}>
          <span className="mac-badge size-9 text-[0.8125rem]" aria-hidden>{initials(user.name)}</span>
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content align="end" sideOffset={8} collisionPadding={8} className={cn(panel, "w-72")}>
          {/* Who, then what can be done, then the way out. */}
          <div className="flex items-center gap-3 px-2 py-2.5">
            <span className="mac-badge size-10 text-sm" aria-hidden>{initials(user.name)}</span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="mt-0.5 truncate text-xs text-muted" title={user.email}>{user.email}</p>
              <p className="mt-1.5 inline-block rounded-full bg-primary-soft px-2 py-0.5 text-[0.6875rem] font-semibold text-primary">{t(`roles.${user.role}`)}</p>
            </div>
          </div>
          {canFull && (
            <div className="border-t border-border py-1.5">
              <button onClick={toggleFull} className={row}>
                <span className={slot}>{full ? <Minimize className="size-[18px] text-primary" aria-hidden /> : <Maximize className="size-[18px] text-primary" aria-hidden />}</span>
                {full ? t("shell.exitFullScreen") : t("shell.fullScreen")}
              </button>
            </div>
          )}
          <div className="border-t border-border pt-1.5">
            <button onClick={onSignOut} className={cn(row, "text-danger")}><span className={slot}><LogOut className="size-[18px]" aria-hidden /></span>{t("shell.signOut")}</button>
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
