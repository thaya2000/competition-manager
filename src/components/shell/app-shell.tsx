"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Search, Trophy, Moon, Sun, LogOut, PanelLeftClose, PanelLeftOpen, Languages, Menu, X } from "lucide-react";
import { NAV } from "@/lib/nav";
import { can, type Role } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import { CommandPalette, OPEN_PALETTE_EVENT } from "@/components/command-palette";
import { apiPost } from "@/lib/api/client";

type Props = {
  user: { name: string; role: Role };
  locale: string;
  editions: { id: string; label: string }[];
  currentEditionId: string | null;
  children: React.ReactNode;
};

export function AppShell({ user, locale, editions, currentEditionId, children }: Props) {
  const t = useTranslations("common");
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [dark, setDark] = useState(false);
  const [, start] = useTransition();
  const router = useRouter();
  const queries = useQueryClient();

  /** Changes a cookie on the server, then reloads what depends on it. */
  const change = (path: string, body?: unknown) =>
    start(async () => {
      await apiPost(path, body);
      await queries.invalidateQueries();
      router.refresh();
    });
  const logout = async () => {
    await apiPost("/api/shell/logout");
    window.location.assign("/login");
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem("cm_theme");
      const d = saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      setDark(d);
      const pref = localStorage.getItem("cm_sidebar");
      setCollapsed(pref ? pref === "1" : matchMedia("(max-width: 1023px)").matches);
    } catch {}
  }, []);
  useEffect(() => { setDrawer(false); }, [pathname]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  const toggleTheme = () => {
    setDark((d) => {
      try { localStorage.setItem("cm_theme", d ? "light" : "dark"); } catch {}
      return !d;
    });
  };
  const toggleSidebar = () =>
    setCollapsed((c) => {
      try { localStorage.setItem("cm_sidebar", c ? "0" : "1"); } catch {}
      return !c;
    });

  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.needs || can(user, i.needs)) })).filter((g) => g.items.length > 0);
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  const nav = (compact: boolean) => (
    <nav aria-label="Main" className="flex-1 overflow-y-auto overscroll-contain px-3 pb-6">
      {groups.map((g) => (
        <div key={g.key} className="mt-5 first:mt-2">
          {!compact && <p className="mb-1.5 px-3 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">{t(`nav.${g.key}`)}</p>}
          <ul className="space-y-0.5">
            {g.items.map((i) => {
              const active = isActive(i.href);
              return (
                <li key={i.key}>
                  <Link
                    href={i.href}
                    title={compact ? t(`nav.${i.key}`) : undefined}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "press flex min-h-10 items-center gap-3 pointer-coarse:min-h-11 rounded-[8px] px-3 py-2 text-sm font-medium",
                      active ? "bg-primary-soft text-primary" : "text-muted [@media(hover:hover)]:hover:bg-primary-soft/60 [@media(hover:hover)]:hover:text-foreground",
                      compact && "justify-center px-0",
                    )}
                  >
                    <i.icon className="size-[18px] shrink-0" aria-hidden />
                    {!compact && <span className="leading-snug">{t(`nav.${i.key}`)}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const brand = (compact: boolean) => (
    <div className={cn("flex h-16 shrink-0 items-center gap-3 px-5", compact && "justify-center px-0")}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-fg shadow-sm"><Trophy className="size-[18px]" aria-hidden /></span>
      {!compact && <span className="text-[0.9375rem] font-semibold leading-tight">{t("appName")}</span>}
    </div>
  );

  const iconBtn = "press flex size-11 items-center justify-center rounded-[8px] text-muted [@media(hover:hover)]:hover:bg-primary-soft sm:size-10";
  const langBtn = (
    <button
      className="press flex h-11 items-center gap-2 rounded-[8px] border border-border bg-card px-3 text-sm font-medium sm:h-10"
      onClick={() => change("/api/shell/set-locale", { locale: locale === "ta" ? "en" : "ta" })}
    >
      <Languages className="size-4" aria-hidden />
      <span lang={locale === "ta" ? "en" : "ta"}>{locale === "ta" ? "EN" : "தமிழ்"}</span>
      <span className="sr-only">{t("shell.language")}</span>
    </button>
  );
  const themeBtn = (
    <button className={iconBtn} onClick={toggleTheme} aria-label={t("shell.theme")}>
      {dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </button>
  );
  const signOutBtn = (
    <button className={iconBtn} onClick={() => start(logout)} aria-label={t("shell.signOut")} title={t("shell.signOut")}>
      <LogOut className="size-[18px]" />
    </button>
  );

  return (
    <div className="h-app flex bg-background">
      <CommandPalette role={user.role} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">{t("shell.skip")}</a>

      {/* Desktop / tablet sidebar */}
      <aside className={cn("no-print hidden shrink-0 flex-col border-r border-border bg-card transition-[width] duration-200 md:flex", collapsed ? "w-[72px]" : "w-[264px]")}>
        {brand(collapsed)}
        {nav(collapsed)}
        <button onClick={toggleSidebar} className="press m-3 flex h-10 items-center justify-center gap-2 rounded-[8px] text-sm text-muted [@media(hover:hover)]:hover:bg-primary-soft" aria-label={collapsed ? t("shell.expand") : t("shell.collapse")}>
          {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <><PanelLeftClose className="size-[18px]" /><span>{t("shell.collapse")}</span></>}
        </button>
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <div className="animate-in absolute inset-y-0 left-0 flex w-[84%] max-w-[320px] flex-col bg-card shadow-lg pt-safe">
            <div className="flex items-center justify-between pr-3">{brand(false)}<button aria-label={t("close")} className={iconBtn} onClick={() => setDrawer(false)}><X className="size-5" /></button></div>
            {nav(false)}
            <div className="border-t border-border p-3 pb-safe">
              <p className="px-1 pb-2 text-sm"><span className="font-medium">{user.name}</span> <span className="text-muted">· {t(`roles.${user.role}`)}</span></p>
              <div className="flex items-center gap-2">
                {langBtn}
                {themeBtn}
                <div className="flex-1" />
                {signOutBtn}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass no-print sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-border/70 px-3 pt-safe sm:gap-3 sm:px-6">
          <button className={cn(iconBtn, "-ml-2 md:hidden")} aria-label={t("nav.more")} onClick={() => setDrawer(true)}><Menu className="size-5" /></button>
          <label className="sr-only" htmlFor="edition-switch">{t("shell.edition")}</label>
          <select
            id="edition-switch"
            value={currentEditionId ?? ""}
            onChange={(e) => change(`/api/shell/editions/${e.target.value}/set-edition`)}
            className="h-11 min-w-0 max-w-[60vw] flex-1 truncate rounded-[8px] sm:h-10 sm:max-w-[16rem] sm:flex-none border border-border bg-card px-3 text-sm font-semibold shadow-sm"
          >
            {editions.length === 0 && <option value="">{t("shell.noEdition")}</option>}
            {editions.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
          </select>
          <button
            className="press hidden h-10 min-w-[220px] items-center gap-2 rounded-[8px] border border-border bg-card px-3 text-sm text-muted shadow-sm lg:flex"
            onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
          >
            <Search className="size-4" aria-hidden /><span className="flex-1 text-left">{t("shell.search")}</span><kbd className="rounded border border-border px-1.5 text-xs">Ctrl K</kbd>
          </button>
          <div className="hidden flex-1 sm:block" />
          <button className={cn(iconBtn, "lg:hidden")} aria-label={t("search")} onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}><Search className="size-[18px]" /></button>
          <div className="hidden items-center gap-2 sm:flex sm:gap-3">
            {langBtn}
            {themeBtn}
            <div className="hidden items-center gap-3 border-l border-border pl-3 xl:flex">
              <div className="text-right leading-tight">
                <p className="whitespace-nowrap text-sm font-medium">{user.name}</p>
                <p className="whitespace-nowrap text-xs text-muted">{t(`roles.${user.role}`)}</p>
              </div>
            </div>
            {signOutBtn}
          </div>
        </header>
        <main id="main" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-[1400px] px-4 py-6 pb-safe sm:px-6 sm:py-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
