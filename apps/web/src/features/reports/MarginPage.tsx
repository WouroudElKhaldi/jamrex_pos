import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { MarginMonthDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useMajor } from "@/ui/export";
import { Alert, Card, PageHeader, Spinner } from "@/ui/layout";
import { Tile } from "./shared";

/** Gross profit month by month: what was sold, less returns, less what those goods cost. */
export function MarginPage() {
  const { t, f, locale, number } = useI18n();
  const money = useMoney();
  const major = useMajor();
  const [year, setYear] = useState(new Date().getFullYear());
  const rows = useQuery({ queryKey: ["report-margin", year], queryFn: () => api.get<MarginMonthDto[]>(`/reports/margin?year=${year}`) });
  const monthName = (m: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-LB" : "en-GB", { month: "long", timeZone: "UTC" }).format(new Date(`${m}-15T00:00:00Z`));
  const sum = (k: "sales" | "returns" | "net" | "cost" | "margin" | "missingCost") => (rows.data ?? []).reduce((n, r) => n + r[k], 0);
  const pct = (margin: number, net: number) => (net > 0 ? `${((margin / net) * 100).toFixed(1)}%` : "—");
  const exportRows = () => [
    [t.reportsMore.month, t.reportsMore.sales, t.reportsMore.returns, t.reportsMore.net, t.reportsMore.cost, t.reportsMore.margin, t.reportsMore.marginPct],
    ...(rows.data ?? []).map((r) => [r.month, major(r.sales), major(r.returns), major(r.net), major(r.cost), major(r.margin), pct(r.margin, r.net)]),
  ];
  const step = "grid size-9 place-items-center rounded-lg border border-line text-ink-2 hover:border-brand hover:text-ink";
  return (
    <>
      <PageHeader exportRows={exportRows} exportName={`margin-${year}`} title={t.reportsMore.marginTitle} subtitle={t.reportsMore.marginSubtitle} />
      <div className="mb-4 flex items-center gap-2" dir="ltr">
        <button className={step} onClick={() => setYear(year - 1)} aria-label={String(year - 1)}><ChevronLeft className="size-4" /></button>
        <span className="w-16 text-center font-semibold tabular-nums text-ink">{year}</span>
        <button className={step} onClick={() => setYear(year + 1)} aria-label={String(year + 1)}><ChevronRight className="size-4" /></button>
      </div>
      {rows.isPending ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Tile label={t.reportsMore.net} value={money.format(sum("net"))} />
            <Tile label={t.reportsMore.margin} value={money.format(sum("margin"))} />
            <Tile label={t.reportsMore.marginPct} value={pct(sum("margin"), sum("net"))} />
          </div>
          {sum("missingCost") > 0 && <Alert tone="warn">{f(t.reportsMore.missingCost, { n: number(sum("missingCost")) })}</Alert>}
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <thead>
                <tr className="border-b border-line text-ink-3">
                  <th className="px-4 py-3 text-start font-medium">{t.reportsMore.month}</th>
                  {[t.reportsMore.sales, t.reportsMore.returns, t.reportsMore.net, t.reportsMore.cost, t.reportsMore.margin, t.reportsMore.marginPct].map((h) => <th key={h} className="px-4 py-3 text-end font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.data?.map((r) => {
                  const quiet = r.sales === 0 && r.returns === 0;
                  return (
                    <tr key={r.month} className={cn(quiet && "text-ink-3")}>
                      <td className="px-4 py-2.5 font-medium">{monthName(r.month)}</td>
                      {[r.sales, r.returns, r.net, r.cost].map((n, i) => <td key={i} className="px-4 py-2.5 text-end tabular-nums">{quiet ? "—" : money.format(n)}</td>)}
                      <td className={cn("px-4 py-2.5 text-end font-semibold tabular-nums", !quiet && (r.margin < 0 ? "text-danger" : "text-ink"))}>{quiet ? "—" : money.format(r.margin)}</td>
                      <td className="px-4 py-2.5 text-end tabular-nums">{pct(r.margin, r.net)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </>
  );
}
