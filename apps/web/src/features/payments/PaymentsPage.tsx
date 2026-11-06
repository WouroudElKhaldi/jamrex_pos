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
  const { t, pick, dateTime } = useI18n();
  const { me, can } = useSession();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const [periodKey, setPeriodKey] = useState<PeriodKey>("month");
  const [custom, setCustom] = useState(periodRange("month"));
  const period = periodKey === "custom" ? custom : periodRange(periodKey);
  const [categoryId, setCategoryId] = useState("");
  const [placeId, setPlaceId] = useState("");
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
    queryKey: ["expenses", period.from, period.to, categoryId, placeId],
    queryFn: () => {
      const p = new URLSearchParams({ from: period.from, to: period.to });
      if (categoryId) p.set("categoryId", categoryId);
      if (placeId) p.set("cashPlaceId", placeId);
      return api.get<ExpenseDto[]>(`/cash/expenses?${p}`);
    },
  });
  const review = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "APPROVED" | "REJECTED" | "QUESTION" }) => api.post(`/cash/expenses/${id}/review`, { decision, note: "" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expenses"] }),
  });

  const catName = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, pick(c)])), [categories.data, pick]);
  const placeName = useMemo(() => new Map((places.data ?? []).map((p) => [p.id, pick(p)])), [places.data, pick]);

  const exMajor = useMajor();
  const exportRows = () => [
    [t.exporting.number, t.payments.paidOn, t.cash.category, t.payments.payee, t.exporting.amount, t.exporting.currency, t.payments.from, t.exporting.by, t.exporting.status, t.exporting.note],
    ...(expenses.data ?? []).map((e) => [e.number, e.paidAt.slice(0, 10), catName.get(e.categoryId) ?? "", e.payee, exMajor(e.amount, e.currency), e.currency, placeName.get(e.cashPlaceId) ?? "", e.actorName, t.cash.status[e.status], e.note]),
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

      <Card className="mt-6 p-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h2 className="me-auto font-semibold text-ink">{t.payments.list}</h2>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink" aria-label={t.payments.allCategories}>
            <option value="">{t.payments.allCategories}</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {pick(c)}
              </option>
            ))}
          </select>
          <select value={placeId} onChange={(e) => setPlaceId(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink" aria-label={t.payments.allSources}>
            <option value="">{t.payments.allSources}</option>
            {places.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {pick(p)}
              </option>
            ))}
          </select>
        </div>
        {review.isError && <Alert>{err.message(review.error)}</Alert>}
        {expenses.isPending ? (
          <Spinner />
        ) : expenses.data?.length === 0 ? (
          <EmptyState icon={<Receipt className="size-6" />} title={t.payments.empty} />
        ) : (
          <ul className="divide-y divide-line">
            {expenses.data?.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="w-10 text-xs text-ink-3" dir="ltr">
                  #{e.number}
                </span>
                <div className="min-w-48 flex-1">
                  <p className="font-medium text-ink">
                    {catName.get(e.categoryId) ?? "—"}
                    {e.payee && <span className="font-normal text-ink-2"> · {e.payee}</span>}
                    {e.kind === "GOODS" && <Badge className="ms-2">{t.payments.goods}</Badge>}
                  </p>
                  <p className="text-xs text-ink-3">
                    {placeName.get(e.cashPlaceId) ?? ""} · {dateTime(e.paidAt)} · {e.actorName}
                    {e.note && ` · ${e.note}`}
                  </p>
                </div>
                <span className="font-semibold tabular-nums text-ink">{money.format(e.amount, e.currency)}</span>
                <Badge tone={STATUS_TONE[e.status]}>{t.cash.status[e.status]}</Badge>
                {can("cash.expense_approve") && e.status !== "APPROVED" && !e.mine && (
                  <div className="flex gap-1">
                    <Button size="sm" onClick={() => review.mutate({ id: e.id, decision: "APPROVED" })}>
                      {t.cash.approve}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => review.mutate({ id: e.id, decision: "QUESTION" })}>
                      {t.cash.question}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-danger" title={t.cash.rejectNote} onClick={() => review.mutate({ id: e.id, decision: "REJECTED" })}>
                      {t.cash.reject}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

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

      <div className="grid gap-4 lg:grid-cols-2">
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
