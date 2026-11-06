import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Truck } from "lucide-react";
import type { LocationSalesReportDto, LocationSalesRowDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { usePeriod } from "../finance/shared";
import { ReportActions, Tile } from "./shared";

const marginOf = (net: number, costMilli: number | undefined) => (costMilli === undefined ? null : net - Math.round(costMilli / 1000));

/** Sales per place they were made: the shop floor, each van, any other location. */
export function SalesByLocationPage() {
  const { t, locale, number } = useI18n();
  const money = useMoney();
  const period = usePeriod("month");
  const params = new URLSearchParams({ from: period.from, to: period.to });
  const report = useQuery({ queryKey: ["report-locations", params.toString()], queryFn: () => api.get<LocationSalesReportDto>(`/reports/locations?${params}`) });
  const data = report.data;
  const name = (r: LocationSalesRowDto) => (r.locationId ? (locale === "ar" ? r.nameAr : r.nameEn) : t.locationReport.unknownPlace);
  const pct = (m: number | null, net: number) => (m === null || net === 0 ? "—" : `${((m / net) * 100).toFixed(1)}%`);
  const dp = money.base?.minorUnits ?? 2;
  const major = (minor: number) => (minor / 10 ** dp).toFixed(dp);
  const csv = () => [
    [t.locationReport.place, t.locationReport.rep, t.itemReports.receipts, t.locationReport.pieces, t.locationReport.products, t.itemReports.sales, t.itemReports.returns, t.itemReports.net, t.locationReport.onAccount, ...(data?.showsMargin ? [t.itemReports.margin] : [])],
    ...(data?.rows ?? []).map((r) => [name(r), r.repName ?? "", String(r.receipts), String(r.pieces), String(r.products), major(r.sales), major(r.returns), major(r.net), major(r.onAccount), ...(data?.showsMargin ? [major(marginOf(r.net, r.costMilli) ?? 0)] : [])]),
    [],
    [t.locationReport.day, t.itemReports.net],
    ...(data?.days ?? []).map((d) => [d.day, major(d.net)]),
  ];
  const totalMargin = data?.showsMargin ? marginOf(data.totals.net, data.totals.costMilli) : null;

  return (
    <>
      <PageHeader title={t.locationReport.title} subtitle={t.locationReport.subtitle} actions={data && <ReportActions csv={csv} filename={`sales-by-place_${period.from}_${period.to}.csv`} />} />
      <div className="mb-4 print:hidden">{period.bar}</div>
      <div className="print-area flex flex-col gap-4">
        <p className="hidden text-sm print:block">{t.locationReport.title} · {period.from} → {period.to}</p>
        {report.isPending ? (
          <Spinner />
        ) : !data || data.rows.length === 0 ? (
          <EmptyState icon={<MapPin className="size-6" />} title={t.itemReports.empty} />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label={t.itemReports.net} value={money.format(data.totals.net)} hint={`${number(data.totals.receipts)} ${t.itemReports.receipts}`} />
              <Tile label={t.locationReport.pieces} value={number(data.totals.pieces)} hint={`${number(data.totals.products)} ${t.locationReport.products}`} />
              <Tile label={t.locationReport.onAccount} value={money.format(data.totals.onAccount)} />
              {data.showsMargin ? <Tile label={t.itemReports.margin} value={money.format(totalMargin)} tone="ok" hint={pct(totalMargin, data.totals.net)} /> : <Tile label={t.itemReports.returns} value={money.format(data.totals.returns)} tone="danger" />}
            </div>

            <Card className="p-4">
              <p className="mb-3 text-sm font-semibold text-ink">{t.locationReport.trend}</p>
              <DailyBars days={data.days} />
            </Card>

            <Card className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-surface-2 text-xs text-ink-3">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">{t.locationReport.place}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.receipts}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.locationReport.pieces}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.locationReport.products}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.sales}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.returns}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.itemReports.net}</th>
                    <th className="px-3 py-3 text-end font-medium">{t.locationReport.onAccount}</th>
                    {data.showsMargin && <th className="px-4 py-3 text-end font-medium">{t.itemReports.margin}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.rows.map((r) => {
                    const m = marginOf(r.net, r.costMilli);
                    const share = data.totals.net > 0 ? Math.max(0, r.net / data.totals.net) : 0;
                    return (
                      <tr key={r.locationId ?? "none"}>
                        <td className="px-4 py-2.5">
                          <p className="flex items-center gap-1.5 font-medium text-ink">
                            {r.kind === "VAN" ? <Truck className="size-4 text-ink-3" /> : <MapPin className="size-4 text-ink-3" />}
                            {name(r)}
                          </p>
                          {r.repName && <p className="text-xs text-ink-3">{r.repName}</p>}
                          <div className="mt-1 h-1 w-full max-w-40 rounded-full bg-surface-2" aria-hidden>
                            <div className="h-1 rounded-full bg-brand" style={{ width: `${share * 100}%` }} />
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-end tabular-nums">{number(r.receipts)}</td>
                        <td className="px-3 py-2.5 text-end tabular-nums">{number(r.pieces)}</td>
                        <td className="px-3 py-2.5 text-end tabular-nums">{number(r.products)}</td>
                        <td className="px-3 py-2.5 text-end tabular-nums">{money.format(r.sales)}</td>
                        <td className="px-3 py-2.5 text-end tabular-nums text-danger">{r.returns ? money.format(-r.returns) : "—"}</td>
                        <td className="px-3 py-2.5 text-end font-semibold tabular-nums text-ink">{money.format(r.net)}</td>
                        <td className="px-3 py-2.5 text-end tabular-nums">{r.onAccount ? money.format(r.onAccount) : "—"}</td>
                        {data.showsMargin && <td className="px-4 py-2.5 text-end tabular-nums text-ok">{money.format(m)} <span className="text-xs text-ink-3">{pct(m, r.net)}</span></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          </>
        )}
      </div>
    </>
  );
}

/** Net sales per day: one column per day from a shared baseline (a day of more returns than sales goes below it). */
function DailyBars({ days }: { days: { day: string; net: number }[] }) {
  const { day: fmtDay } = useI18n();
  const money = useMoney();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.net));
  const min = Math.min(0, ...days.map((d) => d.net));
  const span = max - min;
  const zero = (max / span) * 100; // where the baseline sits, % from the top
  const best = days.reduce((b, d, i) => (d.net > (days[b]?.net ?? -Infinity) ? i : b), 0);
  const h = hover ?? best;
  const shown = days[h];
  return (
    <div>
      <div className="mb-2 flex h-6 items-baseline gap-2 text-sm">
        {shown && (
          <>
            <span className="text-ink-3">{fmtDay(shown.day)}</span>
            <span className="font-semibold tabular-nums text-ink">{money.format(shown.net)}</span>
          </>
        )}
      </div>
      <div className="relative h-40" dir="ltr" onMouseLeave={() => setHover(null)}>
        <div className="absolute inset-x-0 border-t border-line" style={{ top: `${zero}%` }} aria-hidden />
        <div className="absolute inset-0 flex gap-[2px]">
          {days.map((d, i) => {
            const size = (Math.abs(d.net) / span) * 100;
            const up = d.net >= 0;
            return (
              <button
                key={d.day}
                type="button"
                className="relative h-full min-w-0 flex-1 outline-none"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                aria-label={`${d.day}: ${money.format(d.net)}`}
              >
                <span
                  className={`absolute inset-x-0 mx-auto max-w-6 transition-opacity ${up ? "rounded-t-[4px] bg-brand" : "rounded-b-[4px] bg-danger"} ${hover !== null && hover !== i ? "opacity-50" : ""}`}
                  style={up ? { bottom: `${100 - zero}%`, height: `${size}%` } : { top: `${zero}%`, height: `${size}%` }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-ink-3" dir="ltr">
        <span>{days[0] && fmtDay(days[0].day)}</span>
        <span>{days.at(-1) && fmtDay(days.at(-1)!.day)}</span>
      </div>
    </div>
  );
}
