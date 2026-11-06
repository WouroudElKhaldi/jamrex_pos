import { useMemo } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import type { ReceivableRowDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { stamp, useMajor } from "@/ui/export";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";

const BUCKETS = ["current", "d31", "d61", "d91"] as const;

/** Who owes what, and for how long. Age comes from the oldest-first rule: the newest debts are what's left. */
export function ReceivablesPage() {
  const { t, dateTime } = useI18n();
  const money = useMoney();
  const major = useMajor();
  const rows = useQuery({ queryKey: ["customers", "receivables"], queryFn: () => api.get<ReceivableRowDto[]>("/customers/receivables") });
  const listFilters = useMemo<Filter<NonNullable<typeof rows.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.name} ${r.phone}` },
      { key: "balance", label: t.customers.owes, kind: "money", get: (r) => r.balance },
      { key: "late", label: t.customers.buckets.d91, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (r) => (r.d91 > 0 ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<NonNullable<typeof rows.data>[number]>({ rows: rows.data, filters: listFilters, loading: rows.isPending });
  const sum = (k: "balance" | (typeof BUCKETS)[number]) => (rows.data ?? []).reduce((n, r) => n + r[k], 0);
  const exportRows = () => [
    [t.customers.name, t.customers.phone, t.customers.owes, ...BUCKETS.map((b) => t.customers.buckets[b]), t.customers.lastPayment],
    ...(rows.data ?? []).map((r) => [r.name, r.phone, major(r.balance), ...BUCKETS.map((b) => major(r[b])), r.lastPaymentAt ? stamp(r.lastPaymentAt) : ""]),
  ];
  return (
    <>
      <PageHeader exportRows={exportRows} title={t.customers.receivables} subtitle={t.customers.receivablesSubtitle} />
      <FilterBar list={list} />
      {rows.isPending ? (
        <Spinner />
      ) : !rows.data?.length ? (
        <EmptyState icon={<Wallet className="size-6" />} title={t.customers.nobodyOwes} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <thead>
              <tr className="border-b border-line text-ink-3">
                <th className="px-4 py-3 text-start font-medium">{t.customers.name}</th>
                <th className="px-4 py-3 text-end font-medium">{t.customers.owes}</th>
                {BUCKETS.map((b) => <th key={b} className="px-4 py-3 text-end font-medium">{t.customers.buckets[b]}</th>)}
                <th className="px-4 py-3 text-end font-medium">{t.customers.lastPayment}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.rows.map((r) => (
                <tr key={r.customerId}>
                  <td className="px-4 py-2.5"><Link to={`/customers/${r.customerId}`} className="font-medium text-ink hover:text-brand">{r.name}</Link></td>
                  <td className="px-4 py-2.5 text-end font-semibold tabular-nums text-ink">{money.format(r.balance)}</td>
                  {BUCKETS.map((b) => <td key={b} className="px-4 py-2.5 text-end tabular-nums text-ink-2">{r[b] ? money.format(r[b]) : "—"}</td>)}
                  <td className="px-4 py-2.5 text-end text-xs whitespace-nowrap text-ink-3">{r.lastPaymentAt ? dateTime(r.lastPaymentAt) : "—"}</td>
                </tr>
              ))}
              <tr className="bg-surface-2 font-semibold">
                <td className="px-4 py-3 text-ink">{t.customers.total}</td>
                <td className="px-4 py-3 text-end tabular-nums text-ink">{money.format(sum("balance"))}</td>
                {BUCKETS.map((b) => <td key={b} className="px-4 py-3 text-end tabular-nums text-ink">{money.format(sum(b))}</td>)}
                <td />
              </tr>
            </tbody>
          </table>
        </Card>
      )}
      <Pager list={list} />
    </>
  );
}
