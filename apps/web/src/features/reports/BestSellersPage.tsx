import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Gauge } from "lucide-react";
import type { ItemSalesReportDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { ReportActions, useReportFilters } from "./shared";

type By = "qty" | "value";
const TOPS = [10, 20, 50] as const;

/** The top items of a period, ranked by units or by net sales, with each one's share of the total. */
export function BestSellersPage() {
  const { t, f, locale, number } = useI18n();
  const money = useMoney();
  const filters = useReportFilters();
  const [by, setBy] = useState<By>("qty");
  const [top, setTop] = useState<(typeof TOPS)[number]>(20);
  const report = useQuery({ queryKey: ["report-items", filters.params.toString()], queryFn: () => api.get<ItemSalesReportDto>(`/reports/items?${filters.params}`) });

  const measure = (r: ItemSalesReportDto["rows"][number]) => (by === "qty" ? r.qtySold - r.qtyReturned : r.net);
  const all = (report.data?.rows ?? []).filter(filters.matches);
  const ranked = [...all].sort((a, b) => measure(b) - measure(a)).filter((r) => measure(r) > 0).slice(0, top);
  const whole = all.reduce((n, r) => n + Math.max(measure(r), 0), 0);
  const max = ranked[0] ? measure(ranked[0]) : 0;
  const shown = (n: number) => (by === "qty" ? number(n) : money.format(n));
  const chip = (active: boolean) => cn("rounded-full border px-3 py-1.5 text-sm transition", active ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand hover:text-ink");

  const csv = () => [["#", t.itemReports.item, "code", by === "qty" ? t.itemReports.unitsSold : t.itemReports.net], ...ranked.map((r, i) => [String(i + 1), locale === "ar" ? r.nameAr : r.nameEn, r.code, by === "qty" ? String(measure(r)) : (measure(r) / 10 ** (money.base?.minorUnits ?? 2)).toFixed(money.base?.minorUnits ?? 2)])];

  return (
    <>
      <PageHeader title={t.itemReports.bestTitle} subtitle={t.itemReports.bestSubtitle} actions={ranked.length > 0 && <ReportActions csv={csv} filename={`best-sellers_${filters.from}_${filters.to}.csv`} />} />
      {filters.bar}
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        <button className={chip(by === "qty")} onClick={() => setBy("qty")}>{t.itemReports.byQty}</button>
        <button className={chip(by === "value")} onClick={() => setBy("value")}>{t.itemReports.byValue}</button>
        <span className="mx-1 w-px bg-line" aria-hidden />
        {TOPS.map((n) => (
          <button key={n} className={chip(top === n)} onClick={() => setTop(n)}>{f(t.itemReports.top, { n: number(n) })}</button>
        ))}
      </div>
      <div className="print-area">
        <p className="mb-3 hidden text-sm print:block">
          {t.itemReports.bestTitle} · {filters.from} → {filters.to}
        </p>
        {report.isPending ? (
          <Spinner />
        ) : ranked.length === 0 ? (
          <EmptyState icon={<Gauge className="size-6" />} title={t.itemReports.empty} />
        ) : (
          <Card className="divide-y divide-line">
            {ranked.map((r, i) => {
              const v = measure(r);
              return (
                <div key={r.itemId} className="flex items-center gap-4 px-5 py-3">
                  <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-sm font-bold tabular-nums", i < 3 ? "bg-brand text-brand-ink" : "bg-surface-2 text-ink-2")}>{number(i + 1)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="truncate font-medium text-ink">{locale === "ar" ? r.nameAr : r.nameEn}</p>
                      <p className="shrink-0 font-semibold tabular-nums text-ink">{shown(v)}</p>
                    </div>
                    <div className="mt-1.5 flex items-center gap-3">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${max ? (v / max) * 100 : 0}%` }} />
                      </div>
                      <span className="w-12 shrink-0 text-end text-xs tabular-nums text-ink-3">{whole ? `${((v / whole) * 100).toFixed(1)}%` : ""}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </Card>
        )}
      </div>
    </>
  );
}
