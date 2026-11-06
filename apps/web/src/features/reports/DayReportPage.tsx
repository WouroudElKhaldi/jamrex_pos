import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import type { CashPlaceDto, DayReportDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input } from "@/ui/controls";
import { Badge, Card, PageHeader, Spinner } from "@/ui/layout";
import { useMajor } from "@/ui/export";

const today = () => new Intl.DateTimeFormat("en-CA").format(new Date());
const ROWS = ["sales", "change", "refunds", "expenses", "otherIncome", "debtPayments", "transfers", "differences", "net"] as const;

/** The Z-report: one day, one branch, computed from the ledgers (so it never disagrees with them). */
export function DayReportPage() {
  const { t, f, pick, number, dateTime } = useI18n();
  const { me, can } = useSession();
  const money = useMoney();
  const [date, setDate] = useState(today());
  const report = useQuery({ queryKey: ["day-report", date, me.branchId], queryFn: () => api.get<DayReportDto>(`/reports/day?date=${date}`) });
  const places = useQuery({ queryKey: ["cash-places", me.branchId], queryFn: () => api.get<CashPlaceDto[]>("/cash/places") });
  const r = report.data;
  const currencies = r ? Object.keys(r.cash) : [];
  const maxHour = Math.max(1, ...(r?.byHour.map((h) => h.total) ?? [1]));
  const drawerName = (id: string) => {
    const p = places.data?.find((x) => x.id === id);
    return p ? pick(p) : "";
  };

  const exMajor = useMajor();
  // the day's summary, cash per currency and top sellers, as label / value rows
  const exportRows = () => {
    if (!r) return [[t.dayReport.title, date]];
    const d = t.dayReport;
    return [
      [d.title, date],
      [d.salesCount, r.sales.count],
      [d.gross, exMajor(r.sales.gross)],
      [d.discounts, exMajor(r.sales.discounts)],
      [d.total, exMajor(r.sales.total)],
      [d.returns, exMajor(r.sales.returns.total)],
      [d.net, exMajor(r.sales.net)],
      ...(can("reports.margin") ? [[d.margin, exMajor(r.sales.grossMargin)]] : []),
      [d.basket, exMajor(r.sales.averageBasket)],
      [],
      [d.cashTitle, t.exporting.amount],
      ...currencies.map((c) => [c, exMajor(r.cash[c]!.net, c)]),
      [],
      [d.topItems, t.sell.qty, t.exporting.amount],
      ...r.topItems.map((i) => [pick(i), i.qtyBase, exMajor(i.amount)]),
      [],
      [d.byHour, d.salesCount, t.exporting.amount],
      ...r.byHour.map((h) => [h.hour, h.count, exMajor(h.total)]),
    ];
  };

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.dayReport.title}
        subtitle={t.dayReport.subtitle}
        actions={
          <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()} disabled={!r}>
            {t.dayReport.print}
          </Button>
        }
      />
      <Field label={t.dayReport.date} className="mb-6 w-48">
        {(p) => <Input {...p} type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} dir="ltr" />}
      </Field>

      {!r ? (
        <Spinner />
      ) : (
        <div className="print-area flex flex-col gap-6">
          <h2 className="hidden text-xl font-bold print:block">
            {t.dayReport.title} · {pick(me.business)} · {date}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label={t.dayReport.total} value={money.format(r.sales.total)} sub={`${f(t.dayReport.count, { n: number(r.sales.count) })} ${t.dayReport.salesCount}`} />
            <Stat label={t.dayReport.returns} value={money.format(-r.sales.returns.total)} sub={`${number(r.sales.returns.count)} · ${t.dayReport.voids}: ${number(r.sales.voids.count)}`} tone={r.sales.returns.total ? "warn" : undefined} />
            <Stat label={t.dayReport.net} value={money.format(r.sales.net)} sub={`${t.dayReport.basket}: ${money.format(r.sales.averageBasket)}`} strong />
            {can("reports.margin") ? (
              <Stat label={t.dayReport.margin} value={money.format(r.sales.grossMargin)} sub={r.sales.linesWithoutCost ? f(t.dayReport.noCost, { n: r.sales.linesWithoutCost }) : t.dayReport.marginHint} />
            ) : (
              <Stat label={t.dayReport.discounts} value={money.format(r.sales.discounts)} sub={`${t.dayReport.gross}: ${money.format(r.sales.gross)}`} />
            )}
          </div>

          <Card className="overflow-x-auto p-5">
            <h3 className="mb-3 font-semibold text-ink">{t.dayReport.cashTitle}</h3>
            <table className="w-full text-sm">
              <thead className="text-xs text-ink-3">
                <tr>
                  <th />
                  {currencies.map((c) => (
                    <th key={c} className="px-3 py-2 text-end font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ROWS.filter((k) => k === "net" || currencies.some((c) => r.cash[c]![k] !== 0)).map((k) => (
                  <tr key={k} className={cn(k === "net" && "font-semibold")}>
                    <td className="py-2 text-ink-2">{t.dayReport.cashRows[k]}</td>
                    {currencies.map((c) => (
                      <td key={c} className={cn("px-3 py-2 text-end tabular-nums", r.cash[c]![k] < 0 ? "text-danger" : "text-ink")}>
                        {money.format(r.cash[c]![k], c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {r.roundingMilli !== 0 && (
              <p className="mt-3 text-xs text-ink-3">
                {t.dayReport.rounding}: {money.formatMilli(r.roundingMilli)}
              </p>
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="mb-3 font-semibold text-ink">{t.dayReport.shiftsTitle}</h3>
              <ul className="divide-y divide-line text-sm">
                {r.shifts.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 py-2.5">
                    <span className="font-medium text-ink">{f(t.cash.shift, { n: s.number })}</span>
                    <span className="text-ink-2">
                      {drawerName(s.cashPlaceId)} · {s.employeeName} · {dateTime(s.openedAt)}
                    </span>
                    <span className="ms-auto flex gap-1">
                      {s.status === "OPEN" ? (
                        <Badge tone="brand">{t.dayReport.open}</Badge>
                      ) : (
                        Object.entries(s.variance ?? {}).map(([c, v]) => (
                          <Badge key={c} tone={v === 0 ? "ok" : v < 0 ? "danger" : "warn"}>
                            {c}: {v === 0 ? t.cash.exact : `${v < 0 ? t.cash.short : t.cash.over} ${money.format(Math.abs(v), c)}`}
                          </Badge>
                        ))
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {Object.keys(r.expenses.byCurrency).length > 0 && (
                <p className="mt-3 text-sm text-ink-2">
                  {t.dayReport.expensesPaid}: {Object.entries(r.expenses.byCurrency).map(([c, n]) => money.format(n, c)).join(" · ")}
                </p>
              )}
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 font-semibold text-ink">{t.dayReport.topItems}</h3>
              <ol className="flex flex-col gap-2 text-sm">
                {r.topItems.map((i, idx) => (
                  <li key={i.itemId} className="flex items-center gap-3">
                    <span className="w-5 text-ink-3">{idx + 1}</span>
                    <span className="flex-1 text-ink">{pick({ nameAr: i.nameAr, nameEn: i.nameEn })}</span>
                    <span className="text-ink-3">× {number(i.qtyBase)}</span>
                    <span className="w-20 text-end font-semibold tabular-nums text-ink">{money.format(i.amount)}</span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>

          {r.byHour.length > 0 && (
            <Card className="p-5">
              <h3 className="mb-4 font-semibold text-ink">{t.dayReport.byHour}</h3>
              <div className="flex h-36 items-end gap-0.5 sm:gap-1.5" dir="ltr">
                {Array.from({ length: 24 }, (_, h) => r.byHour.find((x) => x.hour === h)).map((b, h) => (
                  <div key={h} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={b ? `${h}:00 · ${b.count} · ${money.format(b.total)}` : `${h}:00`}>
                    <div className="w-full rounded-t bg-brand" style={{ height: `${b ? Math.max(4, (b.total / maxHour) * 110) : 0}px` }} />
                    <span className={`text-[10px] text-ink-3 ${h % 3 ? "max-sm:invisible" : ""}`}>{h}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </>
  );
}

function Stat({ label, value, sub, strong, tone }: { label: string; value: string; sub?: string; strong?: boolean; tone?: "warn" }) {
  return (
    <Card className={cn("p-5", strong && "border-brand")}>
      <p className="text-sm text-ink-3">{label}</p>
      <p className={cn("mt-1 text-2xl font-bold tabular-nums", tone === "warn" ? "text-warn" : "text-ink")}>{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-3">{sub}</p>}
    </Card>
  );
}
