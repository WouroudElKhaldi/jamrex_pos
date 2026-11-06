import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RotateCcw } from "lucide-react";
import type { SaleReturnDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { Input } from "@/ui/controls";
import { Badge, Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { SaleSheet } from "./SalesPage";
import { useMajor, stamp } from "@/ui/export";

const day = (offset = 0) => new Intl.DateTimeFormat("en-CA").format(new Date(Date.now() + offset * 86_400_000));

/** Every return in a period. Opening one shows the original sale with all its returns. */
export function ReturnsPage() {
  const { t, f, locale, number, dateTime } = useI18n();
  const money = useMoney();
  const [range, setRange] = useState({ from: day(-30), to: day() });
  const [saleId, setSaleId] = useState<string | null>(null);
  const returns = useQuery({
    queryKey: ["returns", range.from, range.to],
    queryFn: () => api.get<SaleReturnDto[]>(`/sales/returns?from=${range.from}&to=${range.to}`),
    enabled: !!range.from && !!range.to,
  });
  const rows = returns.data ?? [];
  const sums = useMemo(
    () => ({ value: rows.reduce((s, r) => s + r.total, 0), damaged: rows.reduce((s, r) => s + r.lines.filter((l) => l.condition === "DAMAGED").reduce((n, l) => n + l.qty, 0), 0) }),
    [rows],
  );

  const exMajor = useMajor();
  const exportRows = () => [
    [t.exporting.number, t.exporting.date, t.sell.receipt, t.stockPages.item, t.sell.qty, t.sales.condition, t.exporting.amount, t.sales.reason, t.stockPages.by],
    ...rows.flatMap((r) =>
      r.lines.map((l) => [r.number, stamp(r.at), r.saleNumber, locale === "ar" ? l.nameAr : l.nameEn, l.qty, l.condition === "DAMAGED" ? t.sales.damaged : t.sales.sellable, exMajor(l.amount), r.reason, r.employeeName]),
    ),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.morePages.returnsTitle} subtitle={t.morePages.returnsSubtitle} />
      <div className="mb-4 flex justify-end">
        <div className="flex items-center gap-2">
          <Input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} className="h-9 w-40" dir="ltr" aria-label={t.stockPages.fromDate} />
          <ArrowRight className="size-4 text-ink-3 rtl:-scale-x-100" aria-hidden />
          <Input type="date" value={range.to} min={range.from} max={day()} onChange={(e) => setRange({ ...range, to: e.target.value })} className="h-9 w-40" dir="ltr" aria-label={t.stockPages.toDate} />
        </div>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-ink-3">{t.morePages.returnsCount}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{number(rows.length)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-ink-3">{t.morePages.returnsValue}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-danger">{money.format(sums.value)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-ink-3">{t.morePages.damagedLines}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{number(sums.damaged)}</p>
        </Card>
      </div>
      {returns.isPending ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState icon={<RotateCcw className="size-6" />} title={t.morePages.noReturns} />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id}>
                <button onClick={() => setSaleId(r.saleId)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-start hover:bg-surface-2">
                  <span className="w-28 font-semibold text-ink">{f(t.morePages.returnNo, { n: number(r.number) })}</span>
                  <span className="w-40 text-sm text-ink-2">{dateTime(r.at)}</span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="text-ink">{r.lines.map((l) => `${locale === "ar" ? l.nameAr : l.nameEn} × ${number(l.qty)}`).join("، ")}</span>
                    <span className="block text-xs text-ink-3">
                      {f(t.morePages.onSale, { n: number(r.saleNumber) })} · {r.employeeName}
                      {r.reason && ` · ${r.reason}`}
                    </span>
                  </span>
                  {r.lines.some((l) => l.condition === "DAMAGED") && <Badge tone="danger">{t.morePages.damaged}</Badge>}
                  <span className="w-24 text-end font-semibold tabular-nums text-ink">{money.format(r.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {saleId && <SaleSheet saleId={saleId} onClose={() => setSaleId(null)} />}
    </>
  );
}
