"use client";

import * as React from "react";
import Papa from "papaparse";
import {
  createPaginatedRowModel,
  createSortedRowModel,
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type OnChangeFn,
  type PaginationState,
  type SortingState,
  type ColumnVisibilityState as VisibilityState,
} from "@tanstack/react-table";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Columns3, Download, Inbox, Search, X } from "lucide-react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState, ErrorState, Skeleton } from "@/components/states";
import { cn } from "@/lib/utils";
import "@/components/ui/overlay.css";

type Cmp = string | number | boolean | Date | null | undefined;

export type DataTableColumn<T extends object> = {
  /** Stable id, also the CSV/visibility key. */
  id: string;
  /** Already-translated header text. */
  header: string;
  /** Raw value used for sorting, searching and CSV. Omit for action columns. */
  accessor?: (row: T) => Cmp;
  /** Custom cell. Defaults to the accessor value. */
  cell?: (row: T) => React.ReactNode;
  /** Custom CSV text. Defaults to the accessor value. */
  csv?: (row: T) => string | number | null | undefined;
  sortable?: boolean;
  /** Can be hidden via the Columns menu (default true). */
  hideable?: boolean;
  defaultHidden?: boolean;
  /** Tailwind classes for th/td (e.g. "w-24"). */
  className?: string;
  align?: "left" | "right" | "center";
  /** Numeric columns get tabular numbers. */
  numeric?: boolean;
  /** Mobile card title. Defaults to the first column. */
  primary?: boolean;
  /** Excluded from the mobile card body and CSV (e.g. action buttons). */
  actions?: boolean;
};

export type ServerQuery = { pageIndex: number; pageSize: number; sort: { id: string; desc: boolean } | null; search: string };

export type DataTableProps<T extends object> = {
  columns: DataTableColumn<T>[];
  data: T[];
  getRowId: (row: T) => string;
  /** Accessible table name. */
  label: string;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  /** Shown when there is no data at all (not when search matches nothing). */
  empty?: { title?: string; description?: string; icon?: React.ReactNode; actions?: React.ReactNode };
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Slot for filter controls (selects, chips) rendered beside the search box. */
  filters?: React.ReactNode;
  /** Slot for extra toolbar actions (e.g. the page's secondary buttons). */
  toolbar?: React.ReactNode;
  onRowClick?: (row: T) => void;
  /** Highlight a row (e.g. winners): returns extra classes. */
  rowClassName?: (row: T) => string | undefined;
  pageSize?: number;
  pageSizeOptions?: number[];
  /** "cards" stacks rows as cards below md (default); "scroll" keeps the table and scrolls horizontally. */
  mobile?: "cards" | "scroll";
  exportable?: boolean;
  /** CSV file name without extension. */
  csvName?: string;
  /** Row selection checkboxes; controlled by the parent. */
  selection?: { selected: Set<string>; onChange: (next: Set<string>) => void };
  /**
   * Server-driven mode: sorting, search and paging are done by the caller. `data` is the current page,
   * `total` the full row count. onQueryChange fires (search debounced) whenever the user changes any of them.
   */
  server?: { total: number; onQueryChange: (q: ServerQuery) => void; onExport?: () => void };
  className?: string;
};

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnVisibilityFeature,
});
type F = typeof features;

const asText = (v: Cmp) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v));

/**
 * USAGE (client mode):
 *   const columns: DataTableColumn<Row>[] = [{ id: "name", header: t("name"), accessor: (r) => r.name, sortable: true, primary: true }, ...];
 *   <DataTable label={t("title")} columns={columns} data={rows} getRowId={(r) => r.id} onRowClick={(r) => router.push(..)}
 *     filters={<Select .../>} empty={{ title, description, actions: <Button/> }} csvName="entries" />
 * USAGE (server mode): pass `server={{ total, onQueryChange }}`; refetch in onQueryChange and feed the page as `data`.
 * Handles loading skeletons (`loading`), error state (`error` + `onRetry`), empty vs no-match, column toggle, CSV export.
 * Phones: rows become stacked cards (mobile="cards") or scroll horizontally (mobile="scroll").
 */
export function DataTable<T extends object>({
  columns, data, getRowId, label, loading, error, onRetry, empty, searchable = true, searchPlaceholder, filters, toolbar,
  onRowClick, rowClassName, pageSize: initialPageSize = 20, pageSizeOptions = [10, 20, 50, 100], mobile = "cards",
  exportable = true, csvName = "export", selection, server, className,
}: DataTableProps<T>) {
  const t = useTranslations("ui");
  const locale = useLocale();
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [pagination, setPagination] = React.useState<PaginationState>({ pageIndex: 0, pageSize: initialPageSize });
  const [visibility, setVisibility] = React.useState<VisibilityState>(() =>
    Object.fromEntries(columns.filter((c) => c.defaultHidden).map((c) => [c.id, false])),
  );

  React.useEffect(() => {
    const h = window.setTimeout(() => setDebounced(search), server ? 300 : 120);
    return () => window.clearTimeout(h);
  }, [search, server]);

  // Reset to the first page when the search changes.
  const firstRun = React.useRef(true);
  React.useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
  }, [debounced]);

  // Server mode: report query changes.
  const onQuery = server?.onQueryChange;
  const lastQuery = React.useRef<string>("");
  React.useEffect(() => {
    if (!onQuery) return;
    const s = sorting[0];
    const q: ServerQuery = { pageIndex: pagination.pageIndex, pageSize: pagination.pageSize, sort: s ? { id: s.id, desc: s.desc } : null, search: debounced };
    const key = JSON.stringify(q);
    if (key === lastQuery.current) return;
    const first = lastQuery.current === "";
    lastQuery.current = key;
    if (!first) onQuery(q);
  }, [onQuery, sorting, pagination, debounced]);

  const collator = React.useMemo(() => new Intl.Collator(locale, { numeric: true, sensitivity: "base" }), [locale]);

  const filtered = React.useMemo(() => {
    if (server || !debounced.trim()) return data;
    const needle = debounced.trim().toLowerCase();
    const cols = columns.filter((c) => c.accessor);
    return data.filter((row) => cols.some((c) => asText(c.accessor!(row)).toLowerCase().includes(needle)));
  }, [data, debounced, columns, server]);

  const tableColumns = React.useMemo<ColumnDef<F, T>[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        accessorFn: c.accessor ? (row: T) => c.accessor!(row) : () => null,
        header: c.header,
        enableSorting: !!c.sortable && !!c.accessor,
        enableHiding: c.hideable !== false,
        sortUndefined: "last",
        sortFn: (a: { getValue: (id: string) => unknown }, b: { getValue: (id: string) => unknown }, id: string) => {
          const x = a.getValue(id) as Cmp;
          const y = b.getValue(id) as Cmp;
          if (typeof x === "number" && typeof y === "number") return x - y;
          if (x instanceof Date && y instanceof Date) return x.getTime() - y.getTime();
          return collator.compare(asText(x), asText(y));
        },
      })) as unknown as ColumnDef<F, T>[],
    [columns, collator],
  );

  const onSorting: OnChangeFn<SortingState> = (u) => setSorting(u);
  const onPagination: OnChangeFn<PaginationState> = (u) => setPagination(u);
  const onVisibility: OnChangeFn<VisibilityState> = (u) => setVisibility(u);

  const table = useTable({
    features,
    columns: tableColumns,
    data: filtered,
    getRowId: (row: T) => getRowId(row),
    state: { sorting, pagination, columnVisibility: visibility },
    onSortingChange: onSorting,
    onPaginationChange: onPagination,
    onColumnVisibilityChange: onVisibility,
    enableMultiSort: false,
    manualSorting: !!server,
    manualPagination: !!server,
    rowCount: server ? server.total : undefined,
    autoResetPageIndex: false,
  });

  const rows = table.getRowModel().rows;
  const total = server ? server.total : filtered.length;
  const pages = Math.max(1, Math.ceil(total / pagination.pageSize));
  const pageIndex = Math.min(pagination.pageIndex, pages - 1);
  const from = total === 0 ? 0 : pageIndex * pagination.pageSize + 1;
  const to = Math.min(total, (pageIndex + 1) * pagination.pageSize);

  const visibleCols = columns.filter((c) => visibility[c.id] !== false);
  const hasSearch = debounced.trim().length > 0;
  const showEmpty = !loading && !error && data.length === 0 && !hasSearch;
  const showNoMatch = !loading && !error && rows.length === 0 && (hasSearch || (!!server && data.length === 0));
  const primary = visibleCols.find((c) => c.primary) ?? visibleCols.find((c) => !c.actions) ?? visibleCols[0];

  const toggleSort = (id: string) => {
    setSorting((s) => {
      const cur = s[0];
      if (!cur || cur.id !== id) return [{ id, desc: false }];
      if (!cur.desc) return [{ id, desc: true }];
      return [];
    });
  };

  const exportCsv = () => {
    if (server?.onExport) return server.onExport();
    const cols = visibleCols.filter((c) => !c.actions && (c.accessor || c.csv));
    const source = server ? data : table.getPrePaginatedRowModel().rows.map((r) => r.original);
    const csv = Papa.unparse({
      fields: cols.map((c) => c.header),
      data: source.map((row) => cols.map((c) => (c.csv ? c.csv(row) : asText(c.accessor!(row))) ?? "")),
    });
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${csvName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sel = selection;
  const allOnPage = rows.length > 0 && !!sel && rows.every((r) => sel.selected.has(r.id));
  const togglePage = (checked: boolean) => {
    if (!sel) return;
    const next = new Set(sel.selected);
    rows.forEach((r) => (checked ? next.add(r.id) : next.delete(r.id)));
    sel.onChange(next);
  };
  const toggleRow = (id: string, checked: boolean) => {
    if (!sel) return;
    const next = new Set(sel.selected);
    if (checked) next.add(id); else next.delete(id);
    sel.onChange(next);
  };

  const cellValue = (c: DataTableColumn<T>, row: T): React.ReactNode =>
    c.cell ? c.cell(row) : c.accessor ? asText(c.accessor(row)) : null;
  const alignCls = (c: DataTableColumn<T>) => (c.align === "right" || c.numeric ? "text-right" : c.align === "center" ? "text-center" : "text-left");
  const rowKey = (e: React.KeyboardEvent, row: T) => {
    if (onRowClick && (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
      e.preventDefault();
      onRowClick(row);
    }
  };

  const cards = mobile === "cards";
  const columnCount = visibleCols.length + (sel ? 1 : 0);

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-center gap-2">
        {searchable && (
          <div className="relative min-w-0 flex-1 basis-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder ?? t("table.search")}
              aria-label={t("table.searchLabel")}
              className="h-11 pl-9 pr-10 md:h-10 [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button
                type="button"
                aria-label={t("table.clearSearch")}
                onClick={() => setSearch("")}
                className="press absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center text-muted md:size-10"
              >
                <X className="size-4" aria-hidden />
              </button>
            )}
          </div>
        )}
        {filters && <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("table.filters")}>{filters}</div>}
        <div className="ml-auto flex items-center gap-2">
          {toolbar}
          <Menu.Root>
            <Menu.Trigger asChild>
              <Button variant="secondary" className="h-11 md:h-10"><Columns3 aria-hidden /><span className="hidden sm:inline">{t("table.columns")}</span><span className="sr-only sm:hidden">{t("table.columns")}</span></Button>
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content align="end" sideOffset={6} className="ov-menu z-50 min-w-48 rounded-[12px] border border-border bg-card p-1 shadow-[var(--shadow-md)]">
                {columns.filter((c) => c.hideable !== false && !c.actions).map((c) => (
                  <Menu.CheckboxItem
                    key={c.id}
                    checked={visibility[c.id] !== false}
                    onCheckedChange={(v) => setVisibility((s) => ({ ...s, [c.id]: !!v }))}
                    onSelect={(e) => e.preventDefault()}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[8px] px-3 text-sm outline-none data-[highlighted]:bg-primary-soft md:min-h-9"
                  >
                    <Menu.ItemIndicator className="text-primary">✓</Menu.ItemIndicator>
                    <span className={cn(visibility[c.id] === false && "ml-[1ch]")}>{c.header}</span>
                  </Menu.CheckboxItem>
                ))}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
          {exportable && (
            <Button variant="secondary" className="h-11 md:h-10" onClick={exportCsv} disabled={loading || total === 0} aria-label={t("table.exportLabel")}>
              <Download aria-hidden /><span className="hidden sm:inline">{t("table.export")}</span>
            </Button>
          )}
        </div>
      </div>

      {error ? (
        <ErrorState
          title={t("table.errorTitle")}
          description={t("table.errorDesc")}
          action={onRetry && <Button variant="secondary" onClick={onRetry}>{t("table.retry")}</Button>}
        />
      ) : showEmpty ? (
        <EmptyState
          icon={empty?.icon ?? <Inbox />}
          title={empty?.title ?? t("table.emptyTitle")}
          description={empty?.description ?? t("table.emptyDesc")}
          actions={empty?.actions}
        />
      ) : showNoMatch ? (
        <EmptyState
          icon={<Search />}
          title={t("table.noMatchTitle")}
          description={t("table.noMatchDesc")}
          actions={hasSearch ? <Button variant="secondary" onClick={() => setSearch("")}>{t("table.clearSearch")}</Button> : undefined}
        />
      ) : (
        <>
          {/* Table (always for scroll mode, md+ for cards mode) */}
          <div className={cn("overflow-x-auto rounded-[12px] border border-border bg-card shadow-[var(--shadow-sm)]", cards && "hidden md:block")} aria-busy={loading || undefined}>
            <table className="w-full border-collapse text-sm" aria-label={label}>
              <thead className="bg-background/60">
                <tr>
                  {sel && (
                    <th scope="col" className="w-12 px-3 py-2">
                      <Checkbox checked={allOnPage} onCheckedChange={(v) => togglePage(!!v)} aria-label={label} />
                    </th>
                  )}
                  {visibleCols.map((c) => {
                    const s = sorting[0]?.id === c.id ? (sorting[0].desc ? "desc" : "asc") : null;
                    const sortable = !!c.sortable && !!c.accessor;
                    return (
                      <th
                        key={c.id}
                        scope="col"
                        aria-sort={s === "asc" ? "ascending" : s === "desc" ? "descending" : sortable ? "none" : undefined}
                        className={cn("whitespace-nowrap border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted", alignCls(c), c.className)}
                      >
                        {sortable ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(c.id)}
                            title={s === "asc" ? t("table.sortAsc") : s === "desc" ? t("table.sortDesc") : t("table.sortNone")}
                            className={cn("press -mx-2 inline-flex min-h-11 items-center gap-1 rounded-[8px] px-2 uppercase md:min-h-9 [@media(hover:hover)]:hover:text-foreground", s && "text-foreground")}
                          >
                            {c.header}
                            {s === "asc" ? <ArrowUp className="size-3.5" aria-hidden /> : s === "desc" ? <ArrowDown className="size-3.5" aria-hidden /> : <ChevronsUpDown className="size-3.5 opacity-50" aria-hidden />}
                            <span className="sr-only">{s === "asc" ? t("table.sortAsc") : s === "desc" ? t("table.sortDesc") : t("table.sortNone")}</span>
                          </button>
                        ) : (
                          c.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {loading
                  ? Array.from({ length: 6 }, (_, i) => (
                      <tr key={i} className="border-b border-border last:border-0">
                        <td colSpan={columnCount} className="px-3 py-3"><Skeleton className="h-5" /></td>
                      </tr>
                    ))
                  : rows.map((r) => {
                      const row = r.original;
                      const isSel = sel?.selected.has(r.id);
                      return (
                        <tr
                          key={r.id}
                          tabIndex={onRowClick ? 0 : undefined}
                          onClick={onRowClick ? () => onRowClick(row) : undefined}
                          onKeyDown={onRowClick ? (e) => rowKey(e, row) : undefined}
                          data-selected={isSel || undefined}
                          className={cn(
                            "border-b border-border last:border-0 data-[selected]:bg-primary-soft",
                            onRowClick && "cursor-pointer [@media(hover:hover)]:hover:bg-primary-soft/60",
                            rowClassName?.(row),
                          )}
                        >
                          {sel && (
                            <td className="w-12 px-3 py-2" onClick={(e) => e.stopPropagation()}>
                              <Checkbox checked={!!isSel} onCheckedChange={(v) => toggleRow(r.id, !!v)} aria-label={primary ? asText(primary.accessor?.(row)) : r.id} />
                            </td>
                          )}
                          {visibleCols.map((c) => (
                            <td key={c.id} className={cn("px-3 py-3 align-middle", alignCls(c), c.numeric && "nums", c.className)}>
                              {cellValue(c, row)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>

          {/* Stacked cards on phones */}
          {cards && (
            <ul className="space-y-2 md:hidden" aria-label={label} aria-busy={loading || undefined}>
              {loading
                ? Array.from({ length: 4 }, (_, i) => (
                    <li key={i} className="space-y-2 rounded-[12px] border border-border bg-card p-4"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4" /><Skeleton className="h-4 w-1/2" /></li>
                  ))
                : rows.map((r) => {
                    const row = r.original;
                    const isSel = sel?.selected.has(r.id);
                    const body = visibleCols.filter((c) => c !== primary && !c.actions);
                    const actions = visibleCols.filter((c) => c.actions);
                    return (
                      <li
                        key={r.id}
                        tabIndex={onRowClick ? 0 : undefined}
                        onClick={onRowClick ? () => onRowClick(row) : undefined}
                        onKeyDown={onRowClick ? (e) => rowKey(e, row) : undefined}
                        data-selected={isSel || undefined}
                        className={cn(
                          "rounded-[12px] border border-border bg-card p-4 shadow-[var(--shadow-sm)] data-[selected]:bg-primary-soft",
                          onRowClick && "press cursor-pointer",
                          rowClassName?.(row),
                        )}
                      >
                        <div className="flex items-start gap-3">
                          {sel && (
                            <span onClick={(e) => e.stopPropagation()}>
                              <Checkbox checked={!!isSel} onCheckedChange={(v) => toggleRow(r.id, !!v)} aria-label={primary ? asText(primary.accessor?.(row)) : r.id} />
                            </span>
                          )}
                          <div className="min-w-0 flex-1 font-medium">{primary && cellValue(primary, row)}</div>
                        </div>
                        {body.length > 0 && (
                          <dl className="mt-2 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                            {body.map((c) => (
                              <React.Fragment key={c.id}>
                                <dt className="text-muted">{c.header}</dt>
                                <dd className={cn("min-w-0 break-words", c.numeric && "nums")}>{cellValue(c, row)}</dd>
                              </React.Fragment>
                            ))}
                          </dl>
                        )}
                        {actions.length > 0 && (
                          <div className="mt-3 flex flex-wrap justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                            {actions.map((c) => <React.Fragment key={c.id}>{cellValue(c, row)}</React.Fragment>)}
                          </div>
                        )}
                      </li>
                    );
                  })}
            </ul>
          )}

          {/* Pagination */}
          {!loading && total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
              <p className="nums" aria-live="polite">{t("table.range", { from, to, total })}</p>
              <div className="flex items-center gap-2">
                <label className="hidden items-center gap-2 sm:flex">
                  <span>{t("table.rowsPerPage")}</span>
                  <Select
                    value={pagination.pageSize}
                    onChange={(e) => setPagination({ pageIndex: 0, pageSize: Number(e.target.value) })}
                    className="h-10 w-20"
                  >
                    {pageSizeOptions.map((n) => <option key={n} value={n}>{n}</option>)}
                  </Select>
                </label>
                <Button variant="secondary" size="icon" className="size-11 md:size-10" disabled={pageIndex === 0} aria-label={t("table.previous")} onClick={() => setPagination((p) => ({ ...p, pageIndex: Math.max(0, pageIndex - 1) }))}>
                  <ChevronLeft aria-hidden />
                </Button>
                <span className="nums min-w-20 text-center">{t("table.pageOf", { page: pageIndex + 1, pages })}</span>
                <Button variant="secondary" size="icon" className="size-11 md:size-10" disabled={pageIndex >= pages - 1} aria-label={t("table.next")} onClick={() => setPagination((p) => ({ ...p, pageIndex: Math.min(pages - 1, pageIndex + 1) }))}>
                  <ChevronRight aria-hidden />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
