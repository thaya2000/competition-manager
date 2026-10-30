"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, Loader2, Search, UserPlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { localized } from "@/lib/i18n/localized";
import { searchPeopleAction } from "@/server/actions/registration";
import type { PersonMatch } from "@/server/queries/people-search";

type Props = {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onSelect: (p: PersonMatch) => void;
  onNew: (typed: string) => void;
};

type State = { status: "idle" } | { status: "loading" } | { status: "error" } | { status: "done"; items: PersonMatch[] };

export function PersonFinder({ inputRef, onSelect, onNew }: Props) {
  const t = useTranslations("register");
  const locale = useLocale();
  const listId = useId();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [state, setState] = useState<State>({ status: "idle" });
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return; // panel is hidden below 2 characters
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const items = await searchPeopleAction(term);
        if (mine === seq.current) {
          setState({ status: "done", items });
          setActive(0);
        }
      } catch {
        if (mine === seq.current) setState({ status: "error" });
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [q, retry]);

  const items = state.status === "done" ? state.items : [];
  const showPanel = open && q.trim().length >= 2;

  function choose(p: PersonMatch) {
    setOpen(false);
    setQ("");
    setState({ status: "idle" });
    onSelect(p);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" && items.length) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp" && items.length) {
      e.preventDefault();
      setActive((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Enter" && !(e.ctrlKey || e.metaKey) && showPanel && items[active]) {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input
          ref={inputRef}
          id="find-person"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && items[active] ? `${listId}-${active}` : undefined}
          aria-label={t("find.label")}
          autoComplete="off"
          enterKeyHint="search"
          value={q}
          placeholder={t("find.placeholder")}
          className="h-12 pl-10 pr-10 text-base"
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            if (e.target.value.trim().length >= 2) setState({ status: "loading" });
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        {state.status === "loading" && (
          <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" aria-hidden />
        )}
      </div>

      {showPanel && (
        <div className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-[60dvh] overflow-y-auto overscroll-contain rounded-[12px] border border-border bg-card p-1.5 shadow-lg">
          {state.status === "loading" && (
            <div className="space-y-2 p-2" aria-live="polite">
              <div className="skeleton h-12" />
              <div className="skeleton h-12" />
            </div>
          )}
          {state.status === "error" && (
            <div role="alert" className="flex flex-col items-start gap-2 p-3 text-sm">
              <p className="text-danger">{t("find.error")}</p>
              <Button size="sm" variant="secondary" onMouseDown={(e) => e.preventDefault()} onClick={() => { setState({ status: "loading" }); setRetry((n) => n + 1); }}>
                {t("find.retry")}
              </Button>
            </div>
          )}
          {state.status === "done" && items.length === 0 && (
            <div className="flex flex-col items-start gap-2 p-3 text-sm">
              <p className="text-muted">{t("find.noMatch")}</p>
              <Button size="sm" variant="secondary" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onNew(q.trim()); setQ(""); }}>
                <UserPlus /> {t("find.newPerson")}
              </Button>
            </div>
          )}
          {items.length > 0 && (
            <ul id={listId} role="listbox" aria-label={t("find.results")}>
              {items.map((p, i) => (
                <li
                  key={p.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(p)}
                  onMouseMove={() => setActive(i)}
                  className={cn(
                    "press flex min-h-14 cursor-pointer flex-col justify-center gap-0.5 rounded-[8px] px-3 py-2",
                    i === active && "bg-primary-soft",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-medium">{p.firstName} {p.lastName}</span>
                    {(p.firstNameTa || p.lastNameTa) && (
                      <span lang="ta" className="text-sm text-muted">{[p.firstNameTa, p.lastNameTa].filter(Boolean).join(" ")}</span>
                    )}
                    <span className="nums rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary">{p.personCode}</span>
                    {p.registered && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs text-success">
                        <Check className="size-3" aria-hidden /> {t("find.registered", { index: p.registered.indexNumber })}
                      </span>
                    )}
                  </div>
                  <div className="nums text-xs text-muted">
                    {t("find.born", { date: p.dateOfBirth })}
                    {p.phone ? ` · ${p.phone}` : ""}
                    {p.last
                      ? ` · ${t("find.last", { year: p.last.year, school: p.last.school, grade: p.last.grade, category: localized(locale, p.last.categoryName, p.last.categoryNameTa) })}`
                      : ""}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {items.length > 0 && (
            <div className="border-t border-border p-1.5">
              <Button size="sm" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onNew(q.trim()); setQ(""); }}>
                <UserPlus /> {t("find.newPerson")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
