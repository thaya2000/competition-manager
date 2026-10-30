"use client";

import * as React from "react";
import * as P from "@radix-ui/react-popover";
import { Check, ChevronsUpDown, Loader2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import "./overlay.css";

export type ComboboxOption = { value: string; label: string; description?: string; disabled?: boolean };

/**
 * USAGE (static list):
 *   <Combobox id="school" value={v} onValueChange={setV} options={schools.map(s => ({ value: s.id, label: s.name }))} />
 * USAGE (async / server search): pass `onSearch={(q) => fetch...}` and feed `options`; set `loading` while fetching.
 *   Local filtering is skipped when onSearch is given. `footer` renders under the list (e.g. a "Create new" button),
 *   `renderOption` customises rows (e.g. duplicate hints). Keyboard: type, Up/Down, Enter, Esc, Home/End.
 * Selected option not in `options` (async) can be shown via `selectedLabel`.
 */
export function Combobox({
  id, value, onValueChange, options, placeholder, searchPlaceholder, emptyText, onSearch, loading, disabled, clearable,
  selectedLabel, footer, renderOption, className, "aria-invalid": invalid, "aria-describedby": describedBy,
}: {
  id?: string;
  value: string | null | undefined;
  onValueChange: (value: string | null, option?: ComboboxOption) => void;
  options: ComboboxOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  onSearch?: (query: string) => void;
  loading?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  selectedLabel?: string;
  footer?: React.ReactNode;
  renderOption?: (o: ComboboxOption, state: { selected: boolean; active: boolean }) => React.ReactNode;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const t = useTranslations("ui");
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listId = React.useId();
  const listRef = React.useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value);
  const shownLabel = selected?.label ?? (value ? selectedLabel : undefined);

  const items = React.useMemo(() => {
    if (onSearch || !query.trim()) return options;
    const q = query.trim().toLowerCase();
    return options.filter((o) => o.label.toLowerCase().includes(q) || o.description?.toLowerCase().includes(q));
  }, [options, query, onSearch]);

  React.useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (o: ComboboxOption) => {
    if (o.disabled) return;
    onValueChange(o.value, o);
    setOpen(false);
  };

  const onOpen = (o: boolean) => {
    setOpen(o);
    if (o) {
      setQuery("");
      onSearch?.("");
      setActive(Math.max(0, options.findIndex((x) => x.value === value)));
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(Math.max(0, items.length - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); const o = items[active]; if (o) pick(o); }
  };

  return (
    <P.Root open={open} onOpenChange={onOpen}>
      <div className={cn("relative", className)}>
        <P.Trigger asChild>
          <button
            id={id}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            disabled={disabled}
            className={cn(
              "press flex h-10 w-full items-center justify-between gap-2 rounded-[8px] border border-border bg-card px-3 text-left text-base shadow-sm focus-visible:border-primary disabled:opacity-60 aria-[invalid=true]:border-danger",
              clearable && value && "pr-10",
            )}
          >
            <span className={cn("min-w-0 flex-1 truncate", !shownLabel && "text-muted/70")}>{shownLabel ?? placeholder ?? t("combobox.placeholder")}</span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
          </button>
        </P.Trigger>
        {clearable && value && !disabled && (
          <button
            type="button"
            aria-label={t("combobox.clear")}
            onClick={() => onValueChange(null)}
            className="press absolute right-7 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-muted before:absolute before:-inset-1.5 before:content-['']"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      <P.Portal>
        <P.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="ov-menu z-[60] w-[var(--radix-popover-trigger-width)] min-w-56 overflow-hidden rounded-[12px] border border-border bg-card shadow-[var(--shadow-md)]"
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector("input")?.focus(); }}
        >
          <div className="border-b border-border p-2">
            <input
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); onSearch?.(e.target.value); }}
              onKeyDown={onKey}
              placeholder={searchPlaceholder ?? t("combobox.search")}
              aria-label={searchPlaceholder ?? t("combobox.search")}
              aria-controls={listId}
              aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
              autoComplete="off"
              className="h-10 w-full rounded-[8px] bg-background px-3 text-base outline-none placeholder:text-muted/70 focus-visible:outline-offset-0"
            />
          </div>
          <ul ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto overscroll-contain p-1">
            {loading && (
              <li className="flex items-center gap-2 px-3 py-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" aria-hidden />{t("combobox.loading")}</li>
            )}
            {!loading && items.length === 0 && <li className="px-3 py-3 text-sm text-muted">{emptyText ?? t("combobox.empty")}</li>}
            {items.map((o, i) => {
              const isSel = o.value === value;
              return (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSel}
                  aria-disabled={o.disabled}
                  onPointerMove={() => setActive(i)}
                  onClick={() => pick(o)}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2 rounded-[8px] px-3 py-1.5 text-sm md:min-h-9",
                    i === active && "bg-primary-soft",
                    o.disabled && "cursor-not-allowed opacity-50",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    {renderOption ? renderOption(o, { selected: isSel, active: i === active }) : (
                      <>
                        <span className="block">{o.label}</span>
                        {o.description && <span className="block text-xs text-muted">{o.description}</span>}
                      </>
                    )}
                  </span>
                  {isSel && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                </li>
              );
            })}
          </ul>
          {footer && <div className="border-t border-border p-1">{footer}</div>}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
