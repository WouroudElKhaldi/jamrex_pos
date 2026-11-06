import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Plus, Receipt, Scale } from "lucide-react";
import type { CashPlaceDto, ExpenseDto, MoneyReportDto, MoneyTotals, ShiftDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Input } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { PaymentSheet, expenseCategoriesQuery } from "./PaymentSheet";
import { useMajor } from "@/ui/export";
import { DataTable, FilterBar, useClientList, type Filter } from "@/ui/table";

/** the server sends at most this many payments for a period */
const EXPENSES_SHOWN = 500;

type PeriodKey = "today" | "week" | "month" | "lastMonth" | "custom";

const day = (d: Date) => new Intl.DateTimeFormat("en-CA").format(d);
function periodRange(k: Exclude<PeriodKey, "custom">): { from: string; to: string } {
  const now = new Date();
  if (k === "today") return { from: day(now), to: day(now) };
  if (k === "week") return { from: day(new Date(now.getTime() - 6 * 86_400_000)), to: day(now) };
  if (k === "month") return { from: day(new Date(now.getFullYear(), now.getMonth(), 1)), to: day(now) };
  return { from: day(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: day(new Date(now.getFullYear(), now.getMonth(), 0)) };
}

const STATUS_TONE = { PENDING: "warn", APPROVED: "ok", REJECTED: "danger", QUESTION: "brand" } as const;

export function PaymentsPage() {
  const { t, f, pick, dateTime } = useI18n();
  const { me, can } = useSession();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const [periodKey, setPeriodKey] = useState<PeriodKey>("month");
  const [custom, setCustom] = useState(periodRange("month"));
  const period = periodKey === "custom" ? custom : periodRange(periodKey);
  const [adding, setAdding] = useState(false);

  const places = useQuery({ queryKey: ["cash-places", me.branchId], queryFn: () => api.get<CashPlaceDto[]>("/cash/places") });
  const shift = useQuery({ queryKey: ["shift", me.id], queryFn: () => api.get<ShiftDto | null>("/cash/shift") });
  const categories = useQuery(expenseCategoriesQuery);
  const report = useQuery({
    queryKey: ["money-report", period.from, period.to],
    queryFn: () => api.get<MoneyReportDto>(`/cash/report?from=${period.from}&to=${period.to}`),
    enabled: can("reports.cash"),
  });
  const expenses = useQuery({
    queryKey: ["expenses", period.from, period.to],
    queryFn: () => api.get<ExpenseDto[]>(`/cash/expenses?from=${period.from}&to=${period.to}`),
  });
  const review = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "APPROVED" | "REJECTED" | "QUESTION" }) => api.post(`/cash/expenses/${id}/review`, { decision, note: "" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expenses"] }),
  });

  const catName = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, pick(c)])), [categories.data, pick]);
  const placeName = useMemo(() => new Map((places.data ?? []).map((p) => [p.id, pick(p)])), [places.data, pick]);

  const filters = useMemo<Filter<ExpenseDto>[]>(
    () => [
      { key: "q", label: t.payments.payee, kind: "text", get: (e) => `${e.number} ${e.payee} ${e.note}` },
      { key: "category", label: t.cash.category, kind: "select", options: (categories.data ?? []).map((c) => ({ value: c.id, label: pick(c) })), get: (e) => e.categoryId },
      { key: "place", label: t.payments.from, kind: "select", options: (places.data ?? []).map((x) => ({ value: x.id, label: pick(x) })), get: (e) => e.cashPlaceId },
      { key: "status", label: t.exporting.status, kind: "select", options: (["PENDING", "APPROVED", "REJECTED", "QUESTION"] as const).map((k) => ({ value: k, label: t.cash.status[k] })), get: (e) => e.status },
      { key: "currency", label: t.exporting.currency, kind: "select", get: (e) => e.currency },
      { key: "by", label: t.exporting.by, kind: "select", get: (e) => e.actorName },
      { key: "at", label: t.payments.paidOn, kind: "date", params: ["atFrom", "atTo"], get: (e) => e.paidAt },
    ],
    [t, categories.data, places.data, pick],
  );
  const { list, filtered } = useClientList<ExpenseDto>({ rows: expenses.data, filters, loading: expenses.isPending, error: expenses.error, retry: () => void expenses.refetch() });

  const exMajor = useMajor();
  const exportRows = () => [
    [t.exporting.number, t.payments.paidOn, t.cash.category, t.payments.payee, t.exporting.amount, t.exporting.currency, t.payments.from, t.exporting.by, t.exporting.status, t.exporting.note],
    ...filtered.map((e) => [e.number, e.paidAt.slice(0, 10), catName.get(e.categoryId) ?? "", e.payee, exMajor(e.amount, e.currency), e.currency, placeName.get(e.cashPlaceId) ?? "", e.actorName, t.cash.status[e.status], e.note]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.payments.title}
        subtitle={t.payments.subtitle}
        actions={
          can("cash.expense") && (
            <Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)} disabled={!places.data || !money.ready}>
              {t.payments.add}
            </Button>
          )
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {(["today", "week", "month", "lastMonth", "custom"] as const).map((k) => (
          <button
            key={k}
            onClick={() => setPeriodKey(k)}
            className={cn("rounded-full border px-3 py-1.5 text-sm transition", periodKey === k ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-brand")}
          >
            {t.payments.period[k]}
          </button>
        ))}
        {periodKey === "custom" && (
          <div className="flex items-center gap-2">
            <Input type="date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="h-9 w-40" dir="ltr" aria-label={t.payments.fromDate} />
            <span className="text-ink-3">→</span>
            <Input type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="h-9 w-40" dir="ltr" aria-label={t.payments.toDate} />
          </div>
        )}
      </div>

      {can("reports.cash") && report.data && <ReportCards report={report.data} catName={catName} placeName={placeName} />}

      <section className="mt-6">
        <h2 className="mb-3 font-semibold text-ink">{t.payments.list}</h2>
        {review.isError && <div className="mb-3"><Alert>{err.message(review.error)}</Alert></div>}
        {(expenses.data?.length ?? 0) >= EXPENSES_SHOWN && <div className="mb-3"><Alert tone="warn">{f(t.table.capped, { n: EXPENSES_SHOWN })}</Alert></div>}
        <FilterBar list={list} />
        <DataTable
          list={list}
          rowKey={(e) => e.id}
          emptyIcon={<Receipt className="size-6" />}
          empty={t.payments.empty}
          columns={[
            {
              key: "what",
              header: t.cash.category,
              primary: true,
              cell: (e) => (
                <span className="font-medium text-ink">
                  <span className="me-2 text-xs font-normal text-ink-3" dir="ltr">#{e.number}</span>
                  {catName.get(e.categoryId) ?? "—"}
                  {e.payee && <span className="font-normal text-ink-2"> · {e.payee}</span>}
                  {e.kind === "GOODS" && <Badge className="ms-2">{t.payments.goods}</Badge>}
                  {e.note && <span className="block text-xs font-normal text-ink-3">{e.note}</span>}
                </span>
              ),
            },
            { key: "at", header: t.payments.paidOn, cell: (e) => <span className="whitespace-nowrap">{dateTime(e.paidAt)}</span> },
            { key: "from", header: t.payments.from, cell: (e) => placeName.get(e.cashPlaceId) ?? "" },
            { key: "by", header: t.exporting.by, cell: (e) => e.actorName },
            { key: "amount", header: t.exporting.amount, align: "end", cell: (e) => <span className="font-semibold tabular-nums text-ink">{money.format(e.amount, e.currency)}</span> },
            {
              key: "status",
              header: t.exporting.status,
              align: "end",
              cell: (e) => (
                <span className="inline-flex flex-wrap items-center justify-end gap-1">
                  <Badge tone={STATUS_TONE[e.status]}>{t.cash.status[e.status]}</Badge>
                  {can("cash.expense_approve") && e.status !== "APPROVED" && (!e.mine || me.isOwner) && (
                    <>
                      <Button size="sm" onClick={() => review.mutate({ id: e.id, decision: "APPROVED" })}>{t.cash.approve}</Button>
                      <Button size="sm" variant="secondary" onClick={() => review.mutate({ id: e.id, decision: "QUESTION" })}>{t.cash.question}</Button>
                      <Button size="sm" variant="ghost" className="text-danger" title={t.cash.rejectNote} onClick={() => review.mutate({ id: e.id, decision: "REJECTED" })}>{t.cash.reject}</Button>
                    </>
                  )}
                </span>
              ),
            },
          ]}
        />
      </section>

      {adding && places.data && <PaymentSheet shift={shift.data ?? null} places={places.data} onClose={() => setAdding(false)} />}
    </>
  );
}

function ReportCards({ report, catName, placeName }: { report: MoneyReportDto; catName: Map<string, string>; placeName: Map<string, string> }) {
  const { t, f } = useI18n();
  const money = useMoney();
  const amounts = (m: MoneyTotals) =>
    Object.entries(m.byCurrency).filter(([, n]) => n !== 0).map(([c, n]) => (
      <p key={c} className="tabular-nums">
        {money.format(n, c)}
      </p>
    ));
  const approx = (m: MoneyTotals) => f(t.payments.approxBase, { amount: money.format(m.base) });
  const maxCat = Math.max(1, ...report.byCategory.map((c) => Math.abs(c.totals.base)));

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <p className="flex items-center gap-2 text-sm font-medium text-ok">
            <ArrowDownLeft className="size-4" />
            {t.payments.moneyIn}
          </p>
          <div className="mt-2 text-xl font-bold text-ink">{amounts(report.moneyIn.total).length ? amounts(report.moneyIn.total) : money.format(0)}</div>
          <p className="mt-2 text-xs text-ink-3">
            {t.payments.sales}: {money.format(report.moneyIn.sales.base)} · {t.payments.otherIncome}: {money.format(report.moneyIn.otherIncome.base)}
          </p>
        </Card>
        <Card className="p-5">
          <p className="flex items-center gap-2 text-sm font-medium text-danger">
            <ArrowUpRight className="size-4" />
            {t.payments.moneyOut}
          </p>
          <div className="mt-2 text-xl font-bold text-ink">{amounts(report.moneyOut.total).length ? amounts(report.moneyOut.total) : money.format(0)}</div>
          <p className="mt-2 text-xs text-ink-3">
            {t.payments.expenses}: {money.format(report.moneyOut.expenses.base)} · {t.payments.goods}: {money.format(report.moneyOut.goods.base)}
          </p>
        </Card>
        <Card className="p-5">
          <p className="flex items-center gap-2 text-sm font-medium text-ink-2" title={t.payments.netHint}>
            <Scale className="size-4" />
            {t.payments.net}
          </p>
          <p className={cn("mt-2 text-xl font-bold tabular-nums", report.net.base < 0 ? "text-danger" : "text-ok")}>{money.format(report.net.base)}</p>
          <p className="mt-2 text-xs text-ink-3">{t.payments.netHint}</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-3 font-semibold text-ink">{t.payments.byCategory}</h3>
          <ul className="flex flex-col gap-3">
            {report.byCategory.map((c) => (
              <li key={c.categoryId}>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-ink">
                    {catName.get(c.categoryId) ?? "—"} <span className="text-xs text-ink-3">· {f(t.payments.count, { n: c.count })}</span>
                  </span>
                  <span className="font-semibold tabular-nums text-ink">{money.format(c.totals.base)}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className={cn("h-full rounded-full", c.kind === "GOODS" ? "bg-ink-3" : "bg-brand")} style={{ width: `${(Math.abs(c.totals.base) / maxCat) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {report.byCategory.length > 0 && <p className="mt-4 text-xs text-ink-3">{approx(report.moneyOut.total)}</p>}
        </Card>
        <Card className="p-5">
          <h3 className="mb-3 font-semibold text-ink">{t.payments.bySource}</h3>
          <ul className="divide-y divide-line">
            {report.bySource.map((s) => (
              <li key={s.cashPlaceId} className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-ink">
                  {placeName.get(s.cashPlaceId) ?? "—"} <span className="text-xs text-ink-3">· {f(t.payments.count, { n: s.count })}</span>
                </span>
                <span className="text-end font-semibold text-ink">{amounts(s.totals)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
