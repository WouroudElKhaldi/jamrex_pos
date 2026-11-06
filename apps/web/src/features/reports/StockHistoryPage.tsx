import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import type { StockHistoryRowDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n/i18n";
import { Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { itemLabel } from "../inventory/shared";
import { Pager, useClientList } from "@/ui/table";

const NO_FILTERS: never[] = [];
import { ReportActions, useReportFilters } from "./shared";

const COLS = ["opening", "received", "sold", "returned", "adjusted", "closing"] as const;

/** Per item, all locations together: opening + received − sold + returned ± corrected = closing. */
export function StockHistoryPage() {
  const { t, locale, number } = useI18n();
  const filters = useReportFilters();
  const report = useQuery({ queryKey: ["report-stock", filters.params.toString()], queryFn: () => api.get<StockHistoryRowDto[]>(`/reports/stock?${filters.params}`) });
  const rows = (report.data ?? []).map((r) => ({ ...r, label: itemLabel(r, locale) })).filter((r) => filters.matches({ nameAr: itemLabel(r, "ar"), nameEn: itemLabel(r, "en"), code: r.code }));
  // the report's own filters choose the rows; the pager only decides which show on screen (printing shows all)
  const { list } = useClientList({ rows, filters: NO_FILTERS });
  const onPage = (i: number) => i >= (list.page - 1) * list.limit && i < list.page * list.limit;
  const totals = Object.fromEntries(COLS.map((c) => [c, rows.reduce((n, r) => n + r[c], 0)])) as Record<(typeof COLS)[number], number>;
  const head = { opening: t.itemReports.opening, received: t.itemReports.received, sold: t.itemReports.sold, returned: t.itemReports.returned, adjusted: t.itemReports.adjusted, closing: t.itemReports.closing };
  const cell = (c: (typeof COLS)[number], n: number) =>
    cn(
      "px-3 py-2.5 text-end tabular-nums",
      c === "closing" ? "font-semibold text-ink" : n === 0 ? "text-ink-3" : c === "sold" ? "text-ink" : c === "adjusted" && n < 0 ? "text-danger" : c === "received" || c === "returned" ? "text-ok" : "text-ink-2",
    );
  const csv = () => [[t.itemReports.item, "code", ...COLS.map((c) => head[c])], ...rows.map((r) => [r.label, r.code, ...COLS.map((c) => String(r[c]))])];

  return (
    <>
      <PageHeader title={t.itemReports.stockTitle} subtitle={t.itemReports.stockSubtitle} actions={rows.length > 0 && <ReportActions csv={csv} filename={`stock-history_${filters.from}_${filters.to}.csv`} />} />
      {filters.bar}
      <div className="print-area">
        <p className="mb-3 hidden text-sm print:block">
          {t.itemReports.stockTitle} · {filters.from} → {filters.to}
        </p>
        {report.isPending ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState icon={<History className="size-6" />} title={t.itemReports.emptyStock} />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-xs text-ink-3">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">{t.itemReports.item}</th>
                  {COLS.map((c) => (
                    <th key={c} className="px-3 py-3 text-end font-medium">{head[c]}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r, i) => (
                  <tr key={r.itemId} className={onPage(i) ? undefined : "hidden print:table-row"}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-ink">{r.label}</p>
                      <p className="text-xs text-ink-3" dir="ltr">{r.code}</p>
                    </td>
                    {COLS.map((c) => (
                      <td key={c} className={cell(c, r[c])} dir="ltr">
                        {c === "adjusted" && r[c] > 0 ? "+" : ""}
                        {number(r[c])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-line bg-surface-2 font-semibold">
                <tr>
                  <td className="px-4 py-3 text-ink">{t.itemReports.total}</td>
                  {COLS.map((c) => (
                    <td key={c} className="px-3 py-3 text-end tabular-nums text-ink" dir="ltr">{number(totals[c])}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </Card>
        )}
        <div className="print:hidden"><Pager list={list} /></div>
      </div>
    </>
  );
}
