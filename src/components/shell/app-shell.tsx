"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createElement, useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Search, Trophy, Moon, Sun, LogOut, PanelLeftClose, PanelLeftOpen, Menu, X, UserRound, CalendarDays } from "lucide-react";
import { NAV } from "@/lib/nav";
import { can, type Role } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import { CommandPalette, OPEN_PALETTE_EVENT } from "@/components/command-palette";
import { apiPost } from "@/lib/api/client";

type Props = {
  user: { name: string; role: Role };
  locale: string;
  editions: { id: string; label: string; logo: string | null; portrait: boolean }[];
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
  const edition = editions.find((e) => e.id === currentEditionId);

  /** Changes a cookie on the server; the write event reloads what depends on it. */
  const change = (path: string, body?: unknown) =>
    start(async () => {
      await apiPost(path, body);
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
    <nav aria-label="Main" className="mac-scroll flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
      {groups.map((g) => (
        <div key={g.key} data-group={g.key} className="mac-group mt-5 first:mt-2">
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
                      "mac-row press flex min-h-11 items-center gap-3 px-2 py-1.5 text-sm font-medium",
                      compact && "justify-center px-0",
                    )}
                  >
                    <span className="mac-tile"><i.icon className="size-4" aria-hidden /></span>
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
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-gradient-to-br from-[#6d75f6] to-[#4338ca] text-white shadow-md"><Trophy className="size-[18px]" aria-hidden /></span>
      {!compact && <span className="text-[0.9375rem] font-semibold leading-tight">{t("appName")}</span>}
    </div>
  );

  const iconBtn = "press flex size-11 items-center justify-center rounded-full text-muted [@media(hover:hover)]:hover:bg-primary-soft sm:size-10";
  /** Both languages side by side, the current one lifted, then light or dark. */
  const tools = (
    <div className="mac-control flex h-12 items-center gap-1 p-1">
      {(["en", "ta"] as const).map((l) => (
        <button
          key={l}
          lang={l}
          aria-pressed={locale === l}
          onClick={() => locale !== l && change("/api/shell/set-locale", { locale: l })}
          className="mac-seg press relative h-10 min-w-11 px-3 text-[0.8125rem] font-semibold after:absolute after:-inset-y-0.5 after:inset-x-0"
        >
          {l === "en" ? "EN" : "தமிழ்"}
        </button>
      ))}
      <span className="mx-0.5 h-5 w-px bg-border" aria-hidden />
      <button className={cn(iconBtn, "relative after:absolute after:-inset-0.5 sm:size-10")} onClick={toggleTheme} aria-label={t("shell.theme")} title={t("shell.theme")}>
        {dark ? <Sun className="size-[18px] text-[#f0b44c]" /> : <Moon className="size-[18px] text-primary" />}
      </button>
    </div>
  );
  const signOutBtn = (
    <button className={cn(iconBtn, "relative after:absolute after:-inset-0.5 sm:size-10")} onClick={() => start(logout)} aria-label={t("shell.signOut")} title={t("shell.signOut")}>
      <LogOut className="size-[18px]" />
    </button>
  );

  return (
    <div className="mac-shell h-app flex bg-background md:gap-3 md:p-3">
      <CommandPalette role={user.role} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">{t("shell.skip")}</a>

      {/* Desktop / tablet sidebar */}
      <aside className={cn("mac-pane no-print hidden shrink-0 flex-col rounded-[24px] transition-[width] duration-200 md:flex", collapsed ? "w-[72px]" : "w-[264px]")}>
        {brand(collapsed)}
        {nav(collapsed)}
        <button onClick={toggleSidebar} className="press m-3 flex h-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm text-muted [@media(hover:hover)]:hover:bg-primary-soft" aria-label={collapsed ? t("shell.expand") : t("shell.collapse")}>
          {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <><PanelLeftClose className="size-[18px]" /><span>{t("shell.collapse")}</span></>}
        </button>
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <div className="animate-in absolute inset-y-0 left-0 flex w-[84%] max-w-[320px] flex-col rounded-r-[24px] bg-card shadow-lg pt-safe">
            <div className="flex items-center justify-between pr-3">{brand(false)}<button aria-label={t("close")} className={iconBtn} onClick={() => setDrawer(false)}><X className="size-5" /></button></div>
            {nav(false)}
            <div className="border-t border-border p-3 pb-safe">
              <p className="px-1 pb-2 text-sm"><span className="font-medium">{user.name}</span> <span className="text-muted">· {t(`roles.${user.role}`)}</span></p>
              <div className="flex items-center gap-2">
                {tools}
                <div className="flex-1" />
                {signOutBtn}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col md:gap-3">
        <header className="mac-pane mac-bar no-print sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 px-3 pt-safe sm:gap-3 sm:px-4 md:rounded-[24px] md:px-0">
          <button className={cn(iconBtn, "-ml-2 md:hidden")} aria-label={t("nav.more")} onClick={() => setDrawer(true)}><Menu className="size-5" /></button>
          <div className="mac-control flex h-12 min-w-0 flex-1 items-center gap-1 pl-1.5 sm:max-w-[32rem] sm:flex-initial">
            <span className="mac-crest flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full" aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded picture, already small */}
              {edition?.logo ? <img src={edition.logo} alt="" className={cn("size-full object-cover", edition.portrait && "origin-top scale-150")} /> : <CalendarDays className="size-[18px]" />}
            </span>
            <label className="sr-only" htmlFor="edition-switch">{t("shell.edition")}</label>
            <select
              id="edition-switch"
              value={currentEditionId ?? ""}
              onChange={(e) => change(`/api/shell/editions/${e.target.value}/set-edition`)}
              className="mac-bare h-11 min-w-0 flex-1 truncate pl-2 text-sm font-semibold"
            >
              {/* Lets a long name end in "…" where the styled dropdown is supported; ignored elsewhere. */}
              <button type="button" tabIndex={-1}>{createElement("selectedcontent")}</button>
              {editions.length === 0 && <option value="">{t("shell.noEdition")}</option>}
              {editions.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
            </select>
          </div>
          <div className="hidden flex-1 sm:block" />
          <button
            className="mac-control press hidden h-12 min-w-0 items-center gap-3 overflow-hidden whitespace-nowrap pl-1.5 pr-3 text-sm text-muted lg:flex xl:min-w-[220px]"
            onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
          >
            <span className="mac-crest flex size-9 shrink-0 items-center justify-center rounded-full" aria-hidden><Search className="size-4" /></span>
            <span className="min-w-0 flex-1 truncate text-left">{t("shell.search")}</span>
            <kbd className="rounded-[7px] border border-border bg-card/70 px-2 py-0.5 text-xs shadow-sm">Ctrl K</kbd>
          </button>
          <div className="hidden flex-1 lg:block" />
          <button className={cn(iconBtn, "mac-control shrink-0 lg:hidden")} aria-label={t("search")} onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}><Search className="size-[18px]" /></button>
          <div className="hidden shrink-0 items-center gap-2 sm:flex sm:gap-3">
            {tools}
            {/* Who is signed in and the way out, as one capsule. */}
            <div className="mac-control flex h-12 items-center gap-2.5 p-1 xl:pl-1.5">
              <span className="mac-crest hidden size-9 shrink-0 items-center justify-center rounded-full xl:flex"><UserRound className="size-[18px]" aria-hidden /></span>
              <div className="hidden leading-none xl:block">
                <p className="whitespace-nowrap text-[0.8125rem] font-semibold">{user.name}</p>
                <p className="mt-1 whitespace-nowrap text-[0.6875rem] text-muted">{t(`roles.${user.role}`)}</p>
              </div>
              {signOutBtn}
            </div>
          </div>
        </header>
        <main id="main" className="mac-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain md:rounded-[24px]">
          <div className="mx-auto w-full max-w-[1400px] px-4 py-6 pb-safe sm:px-6 sm:py-5">{children}</div>
        </main>
      </div>
    </div>
  );
}
