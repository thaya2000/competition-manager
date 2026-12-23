"use client";

import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CornerDownLeft, Search } from "lucide-react";
import { NAV } from "@/lib/nav";
import { can, type Role } from "@/lib/auth/permissions";
import { DialogOverlay } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import "@/components/ui/overlay.css";

/** Dispatch this on window to open the palette from a button (e.g. the header search field). */
export const OPEN_PALETTE_EVENT = "cm:open-palette";

/**
 * USAGE: mount once inside the app shell: <CommandPalette role={user.role} />.
 * Opens with Ctrl/Cmd+K or window.dispatchEvent(new Event(OPEN_PALETTE_EVENT)). Lists NAV items the role may see
 * (can(user, item.needs)), labels from common.nav.<key>, filtered by typing; Up/Down + Enter navigates.
 */
export function CommandPalette({ role }: { role: Role }) {
  const t = useTranslations("ui");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef<HTMLUListElement>(null);

  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const openIt = () => setOpen(true);
    window.addEventListener("keydown", key);
    window.addEventListener(OPEN_PALETTE_EVENT, openIt);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener(OPEN_PALETTE_EVENT, openIt);
    };
  }, []);

  const all = React.useMemo(
    () =>
      NAV.flatMap((g) =>
        g.items
          .filter((i) => !i.needs || can({ role }, i.needs))
          .map((i) => ({ ...i, group: tc(`nav.${g.key}`), label: tc(`nav.${i.key}`) })),
      ),
    [role, tc],
  );
  const items = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter((i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)) : all;
  }, [all, query]);

  React.useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); const i = items[active]; if (i) go(i.href); }
  };

  return (
    <D.Root open={open} onOpenChange={(o) => { setOpen(o); if (o) { setQuery(""); setActive(0); } }}>
      <D.Portal>
        <DialogOverlay />
        <D.Content
          className="ov-dialog fixed left-1/2 top-[12dvh] z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-[16px] border border-border bg-card shadow-[var(--shadow-lg)]"
        >
          <D.Title className="sr-only">{t("palette.title")}</D.Title>
          <D.Description className="sr-only">{t("palette.hint")}</D.Description>
          <div className="flex items-center gap-3 border-b border-border px-5 focus-within:border-primary">
            <Search className="size-5 shrink-0 text-primary" aria-hidden />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls="cmdk-list"
              aria-activedescendant={items[active] ? `cmdk-${items[active].key}` : undefined}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={onKey}
              placeholder={t("palette.placeholder")}
              aria-label={t("palette.placeholder")}
              autoComplete="off"
              className="h-14 min-w-0 flex-1 bg-transparent text-base outline-hidden! placeholder:text-muted/70"
            />
          </div>
          <ul ref={listRef} id="cmdk-list" role="listbox" className="max-h-[50dvh] overflow-y-auto overscroll-contain p-2 [scrollbar-width:thin]">
            {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">{t("palette.empty")}</li>}
            {items.map((i, idx) => {
              const Icon = i.icon;
              return (
                <li
                  key={i.key}
                  id={`cmdk-${i.key}`}
                  data-index={idx}
                  role="option"
                  aria-selected={idx === active}
                  onPointerMove={() => setActive(idx)}
                  onClick={() => go(i.href)}
                  className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm", idx === active && "bg-primary-soft")}
                >
                  <Icon className="size-4 shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1">{i.label}</span>
                  <span className="text-xs text-muted">{i.group}</span>
                  {idx === active && <CornerDownLeft className="size-3.5 text-muted" aria-hidden />}
                </li>
              );
            })}
          </ul>
          <p className="ov-foot hidden border-t border-border px-5 py-2.5 text-xs text-muted sm:block">{t("palette.hint")}</p>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
