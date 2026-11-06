import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { ReturnsPageDto, SaleReturnDto } from "@pos/shared";
import { useDocuments } from "@/lib/documents";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Badge, Card, PageHeader } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { SaleSheet } from "./SalesPage";
import { fetchAllPages, useMajor, stamp } from "@/ui/export";

const day = (offset = 0) => new Intl.DateTimeFormat("en-CA").format(new Date(Date.now() + offset * 86_400_000));
const LAST_30_DAYS = { from: day(-30), to: day() };

/** Every return: what came back, from whom, and whether the customer still has some of that sale. Opening one shows the sale. */
export function ReturnsPage() {
  const { t, locale, number, dateTime } = useI18n();
  const { docNo } = useDocuments();
  const money = useMoney();
  const [saleId, setSaleId] = useState<string | null>(null);
  const filters = useMemo<Filter<SaleReturnDto>[]>(
    () => [
      { key: "at", label: t.cols.date, kind: "date" },
      { key: "item", label: t.stockPages.item, kind: "text" },
      { key: "scope", label: t.cols.returnKind, kind: "select", options: [{ value: "partial", label: t.cols.partial }, { value: "full", label: t.cols.full }] },
      { key: "condition", label: t.sales.condition, kind: "select", options: [{ value: "SELLABLE", label: t.sales.sellable }, { value: "DAMAGED", label: t.sales.damaged }] },
      { key: "customer", label: t.cols.customer, kind: "text" },
      { key: "employee", label: t.stockPages.by, kind: "text" },
      { key: "reason", label: t.sales.reason, kind: "text" },
      { key: "number", label: t.cols.number, kind: "text", digits: true },
      { key: "saleNumber", label: t.sell.receipt, kind: "text", digits: true },
      { key: "total", label: t.exporting.amount, kind: "money" },
    ],
    [t],
  );
  const { list, data, query } = useServerList<SaleReturnDto, ReturnsPageDto>({ key: "returns", path: "/sales/returns", filters, initial: LAST_30_DAYS });

  const exMajor = useMajor();
  const kind = (r: SaleReturnDto) => (r.saleFullyReturned ? t.cols.full : t.cols.partial);
  const exportRows = async () => {
    const all = await fetchAllPages<SaleReturnDto>(`/sales/returns?${query()}`);
    return [
      [t.exporting.number, t.exporting.date, t.sell.receipt, t.cols.customer, t.cols.returnKind, t.stockPages.item, t.sell.qty, t.sales.condition, t.exporting.amount, t.sales.reason, t.stockPages.by],
      ...all.flatMap((r) =>
        r.lines.map((l) => [r.number, stamp(r.at), r.saleNumber, r.customerName, kind(r), locale === "ar" ? l.nameAr : l.nameEn, l.qty, l.condition === "DAMAGED" ? t.sales.damaged : t.sales.sellable, exMajor(l.amount), r.reason, r.employeeName]),
      ),
    ];
  };

  const columns: Column<SaleReturnDto>[] = [
    { key: "number", header: t.cols.number, primary: true, cell: (r) => <bdi className="font-semibold tabular-nums text-ink">#{docNo("return", r.number)}</bdi> },
    { key: "at", header: t.cols.date, cell: (r) => <span className="whitespace-nowrap">{dateTime(r.at)}</span> },
    {
      key: "items",
      header: t.cols.whatCameBack,
      cell: (r) => (
        <ul>
          {r.lines.map((l) => (
            <li key={l.saleLineId} className="text-ink">
              {locale === "ar" ? l.nameAr : l.nameEn} <span className="whitespace-nowrap tabular-nums text-ink-3" dir="ltr">× {number(l.qty)}</span>
              {l.condition === "DAMAGED" && <Badge tone="danger" className="ms-1.5">{t.sales.damaged}</Badge>}
            </li>
          ))}
        </ul>
      ),
    },
    { key: "kind", header: t.cols.returnKind, cell: (r) => <Badge tone={r.saleFullyReturned ? "danger" : "warn"}>{kind(r)}</Badge> },
    { key: "sale", header: t.sell.receipt, cell: (r) => <bdi className="tabular-nums">#{docNo("sale", r.saleNumber)}</bdi> },
    { key: "customer", header: t.cols.customer, cell: (r) => r.customerName || "—" },
    { key: "by", header: t.stockPages.by, cell: (r) => r.employeeName },
    { key: "reason", header: t.sales.reason, cell: (r) => r.reason || "—" },
    { key: "total", header: t.exporting.amount, align: "end", cell: (r) => <span className="font-semibold whitespace-nowrap tabular-nums text-ink">{money.format(r.total)}</span> },
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.morePages.returnsTitle} subtitle={t.morePages.returnsSubtitle} />
      <FilterBar list={list} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-ink-3">{t.morePages.returnsCount}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{number(list.total)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-ink-3">{t.morePages.returnsValue}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-danger">{money.format(data?.value ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-ink-3">{t.morePages.damagedLines}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{number(data?.damagedQty ?? 0)}</p>
        </Card>
      </div>
      <DataTable list={list} columns={columns} rowKey={(r) => r.id} onRow={(r) => setSaleId(r.saleId)} emptyIcon={<RotateCcw className="size-6" />} empty={t.morePages.noReturns} />
      {saleId && <SaleSheet saleId={saleId} onClose={() => setSaleId(null)} />}
    </>
  );
}
