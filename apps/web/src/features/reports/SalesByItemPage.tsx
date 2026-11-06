import { useQuery } from "@tanstack/react-query";
import { ChartLine } from "lucide-react";
import type { ItemSalesReportDto, ItemSalesRowDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Alert, Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { Pager, useClientList } from "@/ui/table";

const NO_FILTERS: never[] = [];
import { ReportActions, Tile, useReportFilters } from "./shared";

/** margin in base minor units: net sales minus the frozen cost of what left */
const marginOf = (net: number, costMilli: number | null | undefined) => (costMilli == null ? null : net - Math.round(costMilli / 1000));

export function SalesByItemPage() {
  const { t, locale, number } = useI18n();
  const money = useMoney();
  const filters = useReportFilters();
  const report = useQuery({ queryKey: ["report-items", filters.params.toString()], queryFn: () => api.get<ItemSalesReportDto>(`/reports/items?${filters.params}`) });
  const data = report.data;
  const rows = data?.rows.filter(filters.matches) ?? [];
  const name = (r: ItemSalesRowDto) => (locale === "ar" ? r.nameAr : r.nameEn);
  const pct = (m: number | null, net: number) => (m === null || net === 0 ? "—" : `${((m / net) * 100).toFixed(1)}%`);
  const totalMargin = data?.showsMargin ? marginOf(data.totals.net, data.totals.costMilli) : null;
  // the report's own filters choose the rows; the pager only decides which show on screen (printing shows all)
  const { list } = useClientList({ rows, filters: NO_FILTERS });
  const onPage = (i: number) => i >= (list.page - 1) * list.limit && i < list.page * list.limit;
  const missing = rows.some((r) => (r.missingCost ?? 0) > 0);

  const dp = money.base?.minorUnits ?? 2;
  const major = (minor: number) => (minor / 10 ** dp).toFixed(dp);
  const csv = () => [
    [t.itemReports.item, "code", t.itemReports.receipts, t.itemReports.sold, t.itemReports.returned, t.itemReports.sales, t.itemReports.returns, t.itemReports.net, ...(data?.showsMargin ? [t.itemReports.cost, t.itemReports.margin] : [])],
    ...rows.map((r) => [
      name(r),
      r.code,
      String(r.receipts),
      String(r.qtySold),
      String(r.qtyReturned),
      major(r.sales),
      major(r.returns),
      major(r.net),
      ...(data?.showsMargin ? [major((r.costMilli ?? 0) / 1000), major(marginOf(r.net, r.costMilli) ?? 0)] : []),
    ]),
  ];

  return (
    <>
      <PageHeader title={t.itemReports.salesTitle} subtitle={t.itemReports.salesSubtitle} actions={data && <ReportActions csv={csv} filename={`sales-by-item_${filters.from}_${filters.to}.csv`} />} />
      {filters.bar}
      <div className="print-area">
        <p className="mb-3 hidden text-sm print:block">
          {t.itemReports.salesTitle} · {filters.from} → {filters.to}
        </p>
        {report.isPending ? (
          <Spinner />
        ) : !data || rows.length === 0 ? (
          <EmptyState icon={<ChartLine className="size-6" />} title={t.itemReports.empty} />
        ) : (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label={t.itemReports.net} value={money.format(data.totals.net)} />
              <Tile label={t.itemReports.unitsSold} value={number(data.totals.qtySold - data.totals.qtyReturned)} />
              <Tile label={t.itemReports.returns} value={money.format(data.totals.returns)} tone="danger" />
              {data.showsMargin && <Tile label={t.itemReports.margin} value={money.format(totalMargin)} tone="ok" hint={pct(totalMargin, data.totals.net)} />}
            </div>
            {missing && <div className="mb-3"><Alert tone="warn">{t.itemReports.missingCost}</Alert></div>}
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-2 text-xs text-ink-3">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">{t.itemReports.item}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.receipts}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.sold}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.returned}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.sales}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.returns}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.net}</th>
                    {data.showsMargin && <th className="px-3 py-3 text-end font-medium">{t.itemReports.margin}</th>}
                    {data.showsMargin && <th className="px-4 py-3 text-end font-medium">{t.itemReports.marginPct}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r, i) => {
                    const m = data.showsMargin ? marginOf(r.net, r.costMilli) : null;
                    return (
                      <tr key={r.itemId} className={onPage(i) ? undefined : "hidden print:table-row"}>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-ink">{name(r)}</p>
                          <p className="text-xs text-ink-3" dir="ltr">{r.code}</p>
                        </td>
                        <td className="px-3 py-2.5 text-end tabular-nums text-ink-2">{number(r.receipts)}</td>
                        <td className="px-3 py-2.5 text-end tabular-nums text-ink">{number(r.qtySold)}</td>
                        <td className={cn("px-3 py-2.5 text-end tabular-nums", r.qtyReturned ? "text-danger" : "text-ink-3")}>{number(r.qtyReturned)}</td>
                        <td className="px-3 py-2.5 text-end tabular-nums text-ink-2">{money.format(r.sales)}</td>
                        <td className={cn("px-3 py-2.5 text-end tabular-nums", r.returns ? "text-danger" : "text-ink-3")}>{money.format(r.returns)}</td>
                        <td className="px-3 py-2.5 text-end font-semibold tabular-nums text-ink">{money.format(r.net)}</td>
                        {data.showsMargin && <td className={cn("px-3 py-2.5 text-end tabular-nums", (m ?? 0) < 0 ? "text-danger" : "text-ok")}>{money.format(m)}</td>}
                        {data.showsMargin && <td className="px-4 py-2.5 text-end tabular-nums text-ink-2">{pct(m, r.net)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
            <div className="print:hidden"><Pager list={list} /></div>
          </>
        )}
      </div>
    </>
  );
}
