import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, Plus } from "lucide-react";
import type { CashPlaceDto, IncomeDto, ShiftDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { useAmountForm } from "../cash/CashSheets";
import { incomeCategoriesQuery } from "./CategoriesPage";
import { usePeriod, usePlaceName, usePlaces } from "./shared";
import { DataTable, FilterBar, useClientList, type Filter } from "@/ui/table";

/** the server sends at most this many entries for a period */
const INCOME_SHOWN = 500;
import { useMajor } from "@/ui/export";

const todayLocal = () => new Intl.DateTimeFormat("en-CA").format(new Date());
const COUNTED = new Set(["DRAWER", "SAFE"]);

/** Money in that isn't a sale, over a period, with totals per currency. */
export function IncomePage() {
  const { t, f, pick, number, dateTime } = useI18n();
  const { me } = useSession();
  const money = useMoney();
  const period = usePeriod("month");
  const [adding, setAdding] = useState(false);
  const places = usePlaces();
  const placeName = usePlaceName(places.data);
  const categories = useQuery(incomeCategoriesQuery);
  const shift = useQuery({ queryKey: ["shift", me.id], queryFn: () => api.get<ShiftDto | null>("/cash/shift") });
  const income = useQuery({
    queryKey: ["income", period.from, period.to],
    queryFn: () => api.get<IncomeDto[]>(`/cash/income?from=${period.from}&to=${period.to}`),
  });
  const filters = useMemo<Filter<IncomeDto>[]>(
    () => [
      { key: "q", label: t.finance.payer, kind: "text", get: (r) => `${r.number} ${r.payer} ${r.note}` },
      { key: "category", label: t.finance.category, kind: "select", options: (categories.data ?? []).map((c) => ({ value: c.id, label: pick(c) })), get: (r) => r.categoryId },
      { key: "into", label: t.finance.into, kind: "select", options: (places.data ?? []).map((x) => ({ value: x.id, label: pick(x) })), get: (r) => r.cashPlaceId },
      { key: "currency", label: t.exporting.currency, kind: "select", get: (r) => r.currency },
      { key: "by", label: t.stockPages.by, kind: "select", get: (r) => r.actorName },
      { key: "at", label: t.stockPages.date, kind: "date", params: ["atFrom", "atTo"], get: (r) => r.receivedAt },
    ],
    [t, categories.data, places.data, pick],
  );
  const { list, filtered: rows } = useClientList<IncomeDto>({ rows: income.data, filters, loading: income.isPending, error: income.error, retry: () => void income.refetch() });
  const totals = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.currency, (m.get(r.currency) ?? 0) + r.amount);
    return [...m.entries()];
  }, [rows]);
  const catName = (id: string | null) => {
    const c = id ? categories.data?.find((x) => x.id === id) : null;
    return c ? pick(c) : t.finance.noCategory;
  };

  const exMajor = useMajor();
  const exportRows = () => [
    [t.exporting.number, t.finance.receivedOn, t.finance.category, t.finance.payer, t.exporting.amount, t.exporting.currency, t.finance.into, t.exporting.by, t.exporting.note],
    ...rows.map((r) => {
      const c = categories.data?.find((x) => x.id === r.categoryId);
      return [r.number, r.receivedAt.slice(0, 10), c ? pick(c) : t.finance.noCategory, r.payer, exMajor(r.amount, r.currency), r.currency, placeName(r.cashPlaceId), r.actorName, r.note];
    }),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.finance.incomeTitle} subtitle={t.finance.incomeSubtitle} actions={<Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>{t.finance.addIncome}</Button>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {period.bar}
      </div>
      {(income.data?.length ?? 0) >= INCOME_SHOWN && <div className="mb-4"><Alert tone="warn">{f(t.table.capped, { n: INCOME_SHOWN })}</Alert></div>}
      {totals.length > 0 && (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          {totals.map(([cur, sum]) => (
            <Card key={cur} className="p-4">
              <p className="text-xs text-ink-3">{f(t.finance.totalIn, { currency: cur })}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-ok">{money.format(sum, cur)}</p>
            </Card>
          ))}
        </div>
      )}
      <FilterBar list={list} />
      <DataTable
        list={list}
        rowKey={(r) => r.id}
        emptyIcon={<ArrowDownLeft className="size-6" />}
        empty={t.finance.noIncome}
        columns={[
          {
            key: "cat",
            header: t.finance.category,
            primary: true,
            cell: (r) => (
              <>
                <p className="text-ink"><span className="me-2 text-xs text-ink-3 tabular-nums">#{number(r.number)}</span>{catName(r.categoryId)}</p>
                {(r.payer || r.note) && <p className="text-xs text-ink-3">{[r.payer, r.note].filter(Boolean).join(" · ")}</p>}
              </>
            ),
          },
          { key: "at", header: t.stockPages.date, cell: (r) => <span className="whitespace-nowrap">{dateTime(r.receivedAt)}</span> },
          { key: "into", header: t.finance.into, cell: (r) => placeName(r.cashPlaceId) },
          { key: "by", header: t.stockPages.by, cell: (r) => r.actorName },
          { key: "amount", header: t.cash.amount, align: "end", cell: (r) => <span className="font-semibold tabular-nums text-ok">{money.format(r.amount, r.currency)}</span> },
        ]}
      />
      {adding && places.data && <ReceiveSheet shift={shift.data ?? null} places={places.data} onClose={() => setAdding(false)} />}
    </>
  );
}

/** Record income into a place the person may use: their open drawer, the safe, or bank / wallet / owner. */
function ReceiveSheet({ shift, places, onClose }: { shift: ShiftDto | null; places: CashPlaceDto[]; onClose(): void }) {
  const { t, pick } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const categories = useQuery(incomeCategoriesQuery);
  const targets = places.filter((p) => {
    if (!p.active) return false;
    if (p.kind === "DRAWER") return p.id === shift?.cashPlaceId;
    if (p.kind === "SAFE") return can("cash.safe");
    return can("cash.pay_other");
  });
  const [placeId, setPlaceId] = useState(targets[0]?.id ?? "");
  const place = targets.find((p) => p.id === placeId);
  const counted = !!place && COUNTED.has(place.kind);
  const [categoryId, setCategoryId] = useState("");
  const [payer, setPayer] = useState("");
  const [receivedOn, setReceivedOn] = useState(todayLocal());
  const [note, setNote] = useState("");
  const form = useAmountForm();

  const save = useMutation({
    mutationFn: () => api.post<IncomeDto>("/cash/income", { categoryId, currency: form.currency, amount: form.amount, cashPlaceId: placeId, payer, note, ...(counted ? {} : { receivedOn }) }),
    onSuccess: async () => {
      await Promise.all(["income", "cash-places", "shift", "money-report"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast("ok", t.app.saved);
      onClose();
    },
  });
  const failure = save.error ? [err.message(save.error), err.field(save.error, "cashPlaceId"), err.field(save.error, "receivedOn"), err.field(save.error, "categoryId")].filter(Boolean).join(" · ") : null;
  const chip = (active: boolean) => cn("rounded-xl border px-3 py-2.5 text-sm font-medium transition", active ? "border-brand bg-brand-soft text-brand" : "border-line text-ink-2 hover:bg-surface-2");

  return (
    <Sheet
      open
      onClose={onClose}
      title={t.finance.addIncomeTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!categoryId || !form.amount || !placeId}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {failure && <Alert>{failure}</Alert>}
        <div>
          <p className="mb-2 text-sm font-medium text-ink">{t.finance.into}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {targets.map((p) => (
              <button key={p.id} type="button" onClick={() => setPlaceId(p.id)} className={chip(placeId === p.id)}>
                {p.kind === "DRAWER" ? t.payments.sources.DRAWER : pick(p)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-ink">{t.finance.category}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {categories.data
              ?.filter((c) => c.active)
              .map((c) => (
                <button key={c.id} type="button" onClick={() => setCategoryId(c.id)} className={chip(categoryId === c.id)}>
                  {pick(c)}
                </button>
              ))}
          </div>
        </div>
        {form.fields({ amount: t.cash.amount, currency: t.cash.currency })}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`${t.finance.payer} (${t.app.optional})`} hint={t.finance.payerHint}>
            {(p) => <Input {...p} value={payer} onChange={(e) => setPayer(e.target.value)} />}
          </Field>
          <Field label={t.finance.receivedOn} hint={counted ? t.finance.receivedOnHint : undefined}>
            {(p) => <Input {...p} type="date" value={counted ? todayLocal() : receivedOn} max={todayLocal()} disabled={counted} onChange={(e) => setReceivedOn(e.target.value)} dir="ltr" />}
          </Field>
        </div>
        <Field label={`${t.cash.note} (${t.app.optional})`}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Sheet>
  );
}
