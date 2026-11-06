import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ListFilter, Search, X } from "lucide-react";
import { PAGE_SIZES, type Page } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Button, Input, Select } from "./controls";
import { Alert, Card, EmptyState } from "./layout";
import { Skeleton } from "@/lib/motion";

/**
 * Every list in the app goes through here: a filter bar above, rows in the middle (a table where
 * there's room, cards where there isn't), a pager below. `useServerList` is for lists that grow
 * without end, where the server filters and pages; `useClientList` for lists that are already
 * all here, where the browser does.
 */

export interface Option {
  value: string;
  label: string;
}

export interface Filter<T = unknown> {
  key: string;
  label: string;
  kind: "text" | "select" | "number" | "money" | "date";
  /** for select; left out in a client list, the choices come from the rows */
  options?: Option[];
  /** client lists: what this filter looks at in a row */
  get?(row: T): string | number | null | undefined;
  /** range filters: the two parameter names, when they aren't `${key}Min` and `${key}Max` */
  params?: [string, string];
  /** text box that only takes digits, for document numbers */
  digits?: boolean;
  /** select with no blank "any" choice: it always has a value, from the list's `initial` */
  required?: boolean;
}

export interface Column<T> {
  key: string;
  header: string;
  cell(row: T): ReactNode;
  align?: "start" | "end";
  /** on a card this is the headline, with no label beside it */
  primary?: boolean;
  /** kept in the table, left off the card */
  tableOnly?: boolean;
}

type Values = Record<string, string>;

export interface ListState<T> {
  rows: T[];
  total: number;
  page: number;
  limit: number;
  setPage(n: number): void;
  setLimit(n: number): void;
  loading: boolean;
  refreshing: boolean;
  error: unknown;
  retry(): void;
  filters: Filter<T>[];
  values: Values;
  /** what the filters go back to: a list may start on, say, the last 30 days */
  initial: Values;
  setValue(key: string, value: string): void;
  clear(): void;
}

const changed = <T,>(list: ListState<T>) => [...new Set([...Object.keys(list.values), ...Object.keys(list.initial)])].filter((k) => (list.values[k] ?? "").trim() !== (list.initial[k] ?? "").trim()).length;

const LIMIT_KEY = "pos.pageSize";
const OPEN_KEY = "pos.filtersOpen";

function storedLimit(): number {
  try {
    const n = Number(localStorage.getItem(LIMIT_KEY));
    return (PAGE_SIZES as readonly number[]).includes(n) ? n : 25;
  } catch {
    return 25;
  }
}

const rangeKeys = (f: Filter<never> | Filter<unknown>): [string, string] => f.params ?? (f.kind === "date" ? ["from", "to"] : [`${f.key}Min`, `${f.key}Max`]);

function useListControls(initial: Values) {
  const [values, setValues] = useState<Values>(initial);
  const [page, setPage] = useState(1);
  const [limit, setLimitState] = useState(storedLimit);
  const setValue = useCallback((key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setPage(1);
  }, []);
  const clear = useCallback(() => {
    setValues(initial);
    setPage(1);
  }, [initial]);
  const setLimit = useCallback((n: number) => {
    setLimitState(n);
    setPage(1);
    try {
      localStorage.setItem(LIMIT_KEY, String(n));
    } catch {
      // the choice just won't be remembered
    }
  }, []);
  return { values, setValue, clear, page, setPage, limit, setLimit };
}

const NO_VALUES: Values = {};

/** Sends filters and paging to the server. `path` may already hold fixed parameters; `query()` gives the same filters for an export. */
export function useServerList<T, P extends Page<T> = Page<T>>({ key, path, filters, initial = NO_VALUES }: { key: string; path: string; filters: Filter<T>[]; initial?: Values }) {
  const money = useMoney();
  const c = useListControls(initial);
  const deferred = useDeferredValue(c.values);
  const query = useCallback(() => {
    const p = new URLSearchParams();
    for (const f of filters) {
      const keys = f.kind === "text" || f.kind === "select" ? [f.key] : rangeKeys(f);
      for (const k of keys) {
        let raw = deferred[k]?.trim();
        if (f.digits) raw = raw?.replace(/\D/g, "");
        if (f.kind === "number") raw = raw?.replace(/[^\d-]/g, "").replace(/(?!^)-/g, "");
        if (!raw || raw === "-") continue;
        if (f.kind === "money") {
          const minor = money.parse(raw);
          if (minor !== null) p.set(k, String(minor));
        } else p.set(k, raw);
      }
    }
    return p;
  }, [filters, deferred, money]);
  const sep = path.includes("?") ? "&" : "?";
  const params = query();
  const q = useQuery({
    queryKey: [key, path, params.toString(), c.page, c.limit],
    queryFn: () => {
      const paged = new URLSearchParams(params);
      paged.set("page", String(c.page));
      paged.set("limit", String(c.limit));
      return api.get<P>(`${path}${sep}${paged}`);
    },
    placeholderData: keepPreviousData,
  });
  const total = q.data?.total ?? 0;
  // the list shrank under this page (a filter, a delete): go to the last page that exists
  useEffect(() => {
    if (q.data && !q.isPlaceholderData && c.page > 1 && (c.page - 1) * c.limit >= total) c.setPage(Math.max(1, Math.ceil(total / c.limit)));
  }, [q.data, q.isPlaceholderData, total, c]);
  const list: ListState<T> = {
    rows: q.data?.items ?? [],
    total,
    page: c.page,
    limit: c.limit,
    setPage: c.setPage,
    setLimit: c.setLimit,
    loading: q.isPending,
    refreshing: q.isFetching && !q.isPending,
    error: q.isError ? q.error : null,
    retry: () => void q.refetch(),
    filters,
    values: c.values,
    initial,
    setValue: c.setValue,
    clear: c.clear,
  };
  return { list, data: q.data, query };
}

function matches<T>(row: T, f: Filter<T>, values: Values, parse: (s: string) => number | null): boolean {
  const v = f.get?.(row);
  if (f.kind === "text" || f.kind === "select") {
    const want = values[f.key]?.trim().toLowerCase();
    if (!want) return true;
    return f.kind === "select" ? String(v ?? "").toLowerCase() === want : String(v ?? "").toLowerCase().includes(want);
  }
  const [a, b] = rangeKeys(f);
  const lo = values[a]?.trim();
  const hi = values[b]?.trim();
  if (!lo && !hi) return true;
  if (f.kind === "date") {
    const day = String(v ?? "").slice(0, 10);
    return (!lo || day >= lo) && (!hi || day <= hi);
  }
  const n = Number(v ?? 0);
  const read = (s: string) => (f.kind === "money" ? parse(s) : Number(s));
  const min = lo ? read(lo) : null;
  const max = hi ? read(hi) : null;
  return (min === null || n >= min) && (max === null || n <= max);
}

/** Everything is already here: filters and pages in the browser. `filtered` is what's left, for totals and exports. */
export function useClientList<T>({ rows, filters, loading = false, error = null, retry = () => undefined, initial = NO_VALUES }: { rows: T[] | undefined; filters: Filter<T>[]; loading?: boolean; error?: unknown; retry?(): void; initial?: Values }) {
  const money = useMoney();
  const c = useListControls(initial);
  const deferred = useDeferredValue(c.values);
  const filtered = useMemo(() => (rows ?? []).filter((r) => filters.every((f) => matches(r, f, deferred, money.parse))), [rows, filters, deferred, money.parse]);
  const lastPage = Math.max(1, Math.ceil(filtered.length / c.limit));
  const page = Math.min(c.page, lastPage);
  const withOptions = useMemo(
    () =>
      filters.map((f) => {
        if (f.kind !== "select" || f.options || !f.get) return f;
        const seen = new Set((rows ?? []).map((r) => String(f.get!(r) ?? "")).filter(Boolean));
        return { ...f, options: [...seen].sort().map((value) => ({ value, label: value })) };
      }),
    [filters, rows],
  );
  const list: ListState<T> = {
    rows: filtered.slice((page - 1) * c.limit, page * c.limit),
    total: filtered.length,
    page,
    limit: c.limit,
    setPage: c.setPage,
    setLimit: c.setLimit,
    loading,
    refreshing: false,
    error,
    retry,
    filters: withOptions,
    values: c.values,
    initial,
    setValue: c.setValue,
    clear: c.clear,
  };
  return { list, filtered };
}

function FilterField<T>({ f, list }: { f: Filter<T>; list: ListState<T> }) {
  const { t } = useI18n();
  const box = "h-9 text-sm";
  const label = <span className="mb-1 block truncate text-xs font-medium text-ink-3">{f.label}</span>;
  if (f.kind === "select")
    return (
      <label className="min-w-0">
        {label}
        <Select className={box} value={list.values[f.key] ?? ""} onChange={(e) => list.setValue(f.key, e.target.value)}>
          {!f.required && <option value="">{t.table.any}</option>}
          {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </label>
    );
  if (f.kind === "text")
    return (
      <label className="min-w-0">
        {label}
        <Input className={box} value={list.values[f.key] ?? ""} inputMode={f.digits ? "numeric" : undefined} dir={f.digits ? "ltr" : undefined} onChange={(e) => list.setValue(f.key, e.target.value)} />
      </label>
    );
  const [a, b] = rangeKeys(f);
  const type = f.kind === "date" ? "date" : "text";
  const mode = f.kind === "date" ? undefined : f.kind === "money" ? "decimal" : "numeric";
  return (
    <div className={cn("min-w-0", f.kind === "date" && "col-span-2")}>
      {label}
      <div className="grid grid-cols-2 gap-1.5">
        <Input className={box} type={type} inputMode={mode} dir="ltr" placeholder={t.table.min} aria-label={`${f.label} ${t.table.min}`} value={list.values[a] ?? ""} onChange={(e) => list.setValue(a, e.target.value)} />
        <Input className={box} type={type} inputMode={mode} dir="ltr" placeholder={t.table.max} aria-label={`${f.label} ${t.table.max}`} value={list.values[b] ?? ""} onChange={(e) => list.setValue(b, e.target.value)} />
      </div>
    </div>
  );
}

/** The bar above a list. The first text filter called `q` becomes the wide search box; the rest fold away. */
export function FilterBar<T>({ list, placeholder, extra }: { list: ListState<T>; placeholder?: string; extra?: ReactNode }) {
  const { t, f: fmt } = useI18n();
  const search = list.filters.find((x) => x.key === "q");
  const rest = list.filters.filter((x) => x !== search);
  const active = changed(list);
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(OPEN_KEY);
      return saved === null ? window.innerWidth >= 1024 : saved === "1";
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(OPEN_KEY, open ? "0" : "1");
    } catch {
      // the choice just won't be remembered
    }
  };
  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {search && (
          <div className="relative min-w-0 flex-1 basis-56">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input value={list.values.q ?? ""} onChange={(e) => list.setValue("q", e.target.value)} placeholder={placeholder ?? search.label} aria-label={search.label} className="h-10 ps-9" />
          </div>
        )}
        {rest.length > 0 && (
          <Button variant="secondary" icon={<ListFilter className="size-4" />} onClick={toggle} aria-expanded={open}>
            {t.table.filters}
            {active > 0 && <span className="ms-1 rounded-full bg-brand px-1.5 text-xs text-brand-ink tabular-nums">{active}</span>}
          </Button>
        )}
        {active > 0 && <Button variant="ghost" icon={<X className="size-4" />} onClick={list.clear}>{t.table.clear}</Button>}
        {extra}
        <p className="ms-auto text-sm text-ink-3 tabular-nums" aria-live="polite">{fmt(t.table.results, { n: list.total })}</p>
      </div>
      {open && rest.length > 0 && (
        <Card className="grid grid-cols-2 gap-3 p-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
          {rest.map((x) => <FilterField key={x.key} f={x} list={list} />)}
        </Card>
      )}
    </div>
  );
}

/** 1 … 4 5 [6] 7 8 … 20 */
function pageNumbers(page: number, last: number): (number | null)[] {
  const keep = new Set([1, last, page - 1, page, page + 1].filter((n) => n >= 1 && n <= last));
  const sorted = [...keep].sort((a, b) => a - b);
  return sorted.flatMap((n, i) => (i > 0 && n - sorted[i - 1]! > 1 ? [null, n] : [n]));
}

export function Pager<T>({ list }: { list: ListState<T> }) {
  const { t, f } = useI18n();
  const last = Math.max(1, Math.ceil(list.total / list.limit));
  if (list.total === 0) return null;
  const from = (list.page - 1) * list.limit + 1;
  const to = Math.min(list.total, list.page * list.limit);
  const step = "grid size-9 place-items-center rounded-lg border border-line bg-surface text-ink-2 transition hover:border-brand hover:text-ink disabled:opacity-40 disabled:hover:border-line";
  return (
    <nav aria-label={t.table.pages} className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-ink-2">
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2">
          <span className="whitespace-nowrap">{t.table.perPage}</span>
          <Select className="h-9 w-20 text-sm" value={list.limit} onChange={(e) => list.setLimit(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </label>
        <span className="whitespace-nowrap tabular-nums">{f(t.table.showing, { from, to, total: list.total })}</span>
      </div>
      {last > 1 && (
        <div className="flex items-center gap-1">
          <button className={step} disabled={list.page <= 1} onClick={() => list.setPage(list.page - 1)} aria-label={t.table.previous}><ChevronRight className="size-4 ltr:rotate-180" /></button>
          <span className="px-2 tabular-nums sm:hidden">{list.page} / {last}</span>
          <div className="hidden items-center gap-1 sm:flex">
            {pageNumbers(list.page, last).map((n, i) =>
              n === null ? (
                <span key={`gap${i}`} className="w-6 text-center text-ink-3">…</span>
              ) : (
                <button key={n} onClick={() => list.setPage(n)} aria-current={n === list.page ? "page" : undefined} className={cn("h-9 min-w-9 rounded-lg border px-2 tabular-nums transition", n === list.page ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface hover:border-brand hover:text-ink")}>
                  {n}
                </button>
              ),
            )}
          </div>
          <button className={step} disabled={list.page >= last} onClick={() => list.setPage(list.page + 1)} aria-label={t.table.next}><ChevronLeft className="size-4 ltr:rotate-180" /></button>
        </div>
      )}
    </nav>
  );
}

/**
 * Rows and pager. The wrapper measures its own width, not the screen's: with the menu open a
 * tablet has less room than a phone in landscape, so cards take over whenever a table wouldn't fit.
 */
export function DataTable<T>({ list, columns, rowKey, onRow, expanded, empty, emptyIcon, rowClass }: { list: ListState<T>; columns: Column<T>[]; rowKey(row: T): string; onRow?(row: T): void; expanded?(row: T): ReactNode; empty: string; emptyIcon?: ReactNode; rowClass?(row: T): string | false | undefined }) {
  const { t } = useI18n();
  const err = useErrorText();
  const filtering = changed(list) > 0;
  if (list.error)
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert>{err.message(list.error)}</Alert>
        <Button variant="secondary" onClick={list.retry}>{t.app.retry}</Button>
      </div>
    );
  if (list.loading) return <TableSkeleton cols={Math.min(columns.length, 6)} />;
  if (list.rows.length === 0) return <EmptyState icon={emptyIcon ?? <ListFilter className="size-6" />} title={filtering ? t.table.noMatch : empty} action={filtering ? <Button variant="secondary" onClick={list.clear}>{t.table.clear}</Button> : undefined} />;
  const primary = columns.find((c) => c.primary) ?? columns[0]!;
  const others = columns.filter((c) => c !== primary && !c.tableOnly);
  return (
    <div className="@container">
      <div className={cn("transition-opacity", list.refreshing && "opacity-60")}>
        <Card className="hidden overflow-x-auto @3xl:block">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-xs text-ink-3">
              <tr>{columns.map((c) => <th key={c.key} className={cn("px-4 py-3 font-medium whitespace-nowrap", c.align === "end" ? "text-end" : "text-start")}>{c.header}</th>)}</tr>
            </thead>
            <tbody className="stagger divide-y divide-line">
              {list.rows.map((r) => {
                const more = expanded?.(r);
                return (
                  <Fragment key={rowKey(r)}>
                    <tr onClick={onRow ? () => onRow(r) : undefined} className={cn("transition-colors", onRow && "cursor-pointer hover:bg-surface-2", rowClass?.(r))}>
                      {columns.map((c) => <td key={c.key} className={cn("px-4 py-3 text-ink-2", c.align === "end" && "text-end")}>{c.cell(r)}</td>)}
                    </tr>
                    {more && <tr className="bg-surface-2"><td colSpan={columns.length} className="px-4 py-3">{more}</td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Card>
        <ul className="stagger flex flex-col gap-2 @3xl:hidden">
          {list.rows.map((r) => {
            const more = expanded?.(r);
            return (
              <li key={rowKey(r)}>
                <Card className={cn("p-4 transition", onRow && "hover:border-brand/40 active:scale-[0.99]", rowClass?.(r))}>
                  <div onClick={onRow ? () => onRow(r) : undefined} className={cn(onRow && "cursor-pointer")}>
                    <div className="min-w-0 font-medium text-ink">{primary.cell(r)}</div>
                    <dl className="mt-2 grid gap-1.5 text-sm">
                      {others.map((c) => (
                        <div key={c.key} className="flex items-baseline justify-between gap-3">
                          {c.header && <dt className="shrink-0 text-xs text-ink-3">{c.header}</dt>}
                          <dd className="min-w-0 text-end text-ink-2">{c.cell(r)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  {more && <div className="mt-3 border-t border-line pt-3">{more}</div>}
                </Card>
              </li>
            );
          })}
        </ul>
      </div>
      <Pager list={list} />
    </div>
  );
}

/** The shape of a table (or its cards on narrow screens) while the first page loads. */
function TableSkeleton({ cols }: { cols: number }) {
  const { t } = useI18n();
  const widths = ["w-2/3", "w-1/2", "w-3/4", "w-2/5", "w-1/3", "w-1/2"];
  return (
    <div className="@container fade-in" role="status" aria-label={t.app.loading}>
      <Card className="hidden overflow-hidden @3xl:block">
        <div className="flex gap-4 bg-surface-2 px-4 py-3.5">{Array.from({ length: cols }, (_, c) => <Skeleton key={c} className="h-3 flex-1 opacity-60" />)}</div>
        {Array.from({ length: 6 }, (_, r) => (
          <div key={r} className="flex gap-4 border-t border-line px-4 py-4">
            {Array.from({ length: cols }, (_, c) => <div key={c} className="flex-1"><Skeleton className={cn("h-3.5", widths[(r + c) % widths.length])} /></div>)}
          </div>
        ))}
      </Card>
      <div className="flex flex-col gap-2 @3xl:hidden">
        {Array.from({ length: 4 }, (_, r) => (
          <Card key={r} className="flex flex-col gap-2.5 p-4">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-3 w-2/5" />
          </Card>
        ))}
      </div>
    </div>
  );
}
