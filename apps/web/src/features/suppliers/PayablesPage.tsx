import { useMemo } from "react";
import { useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import type { PayableRowDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { stamp, useMajor } from "@/ui/export";
import { PageHeader } from "@/ui/layout";
import { DataTable, FilterBar, useClientList, type Column, type Filter } from "@/ui/table";
import { Tile } from "../reports/shared";

/** Every supplier we owe, the overdue ones first: what is past the supplier's terms is in red. */
export function PayablesPage() {
  const { t, f, number, day } = useI18n();
  const money = useMoney();
  const major = useMajor();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["suppliers", "payables"], queryFn: () => api.get<PayableRowDto[]>("/suppliers/payables") });
  const filters = useMemo<Filter<PayableRowDto>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.name} ${r.phone}` },
      { key: "overdue", label: t.payables.overdueOnly, kind: "select", options: [{ value: "yes", label: t.app.yes }], get: (r) => (r.overdue > 0 ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<PayableRowDto>({ rows: q.data, filters, loading: q.isPending });
  const rows = q.data ?? [];
  const total = rows.reduce((n, r) => n + r.balance, 0);
  const overdue = rows.reduce((n, r) => n + r.overdue, 0);

  const columns: Column<PayableRowDto>[] = [
    { key: "name", header: t.purchases.supplier, primary: true, cell: (r) => <span className="font-semibold text-ink">{r.name}</span> },
    { key: "phone", header: t.suppliers.phone, cell: (r) => <bdi dir="ltr">{r.phone || "—"}</bdi> },
    { key: "terms", header: t.suppliers.terms, cell: (r) => (r.paymentTermsDays ? f(t.payables.days, { n: number(r.paymentTermsDays) }) : t.payables.onDelivery) },
    { key: "oldest", header: t.payables.oldest, cell: (r) => (r.oldestUnpaidAt ? day(r.oldestUnpaidAt) : "—") },
    { key: "last", header: t.payables.lastPaid, cell: (r) => (r.lastPaymentAt ? day(r.lastPaymentAt) : "—") },
    { key: "overdue", header: t.payables.overdue, align: "end", cell: (r) => (r.overdue ? <span className="font-semibold tabular-nums text-danger">{money.format(r.overdue)}</span> : "—") },
    { key: "balance", header: t.suppliers.weOwe, align: "end", cell: (r) => <span className="font-semibold tabular-nums text-ink">{money.format(r.balance)}</span> },
  ];
  const exportRows = () => [
    [t.purchases.supplier, t.suppliers.phone, t.suppliers.terms, t.payables.oldest, t.payables.lastPaid, t.payables.overdue, t.suppliers.weOwe],
    ...rows.map((r) => [r.name, r.phone, r.paymentTermsDays, r.oldestUnpaidAt ? stamp(r.oldestUnpaidAt) : "", r.lastPaymentAt ? stamp(r.lastPaymentAt) : "", major(r.overdue), major(r.balance)]),
  ];

  return (
    <>
      <PageHeader title={t.payables.title} subtitle={t.payables.subtitle} exportRows={exportRows} exportName="payables" />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Tile label={t.payables.total} value={money.format(total)} hint={f(t.payables.suppliersN, { n: number(rows.length) })} />
        <Tile label={t.payables.overdue} value={money.format(overdue)} tone={overdue ? "danger" : undefined} />
      </div>
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(r) => r.supplierId} onRow={(r) => navigate(`/suppliers/${r.supplierId}`)} emptyIcon={<Wallet className="size-6" />} empty={t.payables.none} />
    </>
  );
}
