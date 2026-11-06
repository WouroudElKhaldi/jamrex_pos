import { useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Banknote, Pencil, Phone } from "lucide-react";
import { changePlans, creditRoom, paymentState, type CustomerDetailDto, type DebtMoveKind, type DebtPaymentDto, type ShiftDto, type StatementLineDto, type TillStateDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { stamp, useMajor } from "@/ui/export";
import { Button, Field, Input } from "@/ui/controls";
import { Alert, Card, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { pricedCurrencies } from "../sell/cart";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { CustomerEditor, useCustomerBase } from "./CustomersPage";

/** One customer: what they owe, which sales are still open, and every movement on their account. */
export function CustomerPage() {
  const { id = "" } = useParams();
  const { t, f, dateTime } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const major = useMajor();
  const base = useCustomerBase();
  const detail = useQuery({ queryKey: ["customers", "detail", id], queryFn: () => api.get<CustomerDetailDto>(`/customers/${id}`) });
  const statement = useQuery({ queryKey: ["customers", "statement", id], queryFn: () => api.get<StatementLineDto[]>(`/customers/${id}/statement`) });
  const stListFilters = useMemo<Filter<NonNullable<typeof statement.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.note} ${r.actorName} ${r.number ?? ""}` },
      { key: "kind", label: t.finance.movement, kind: "select", get: (r) => r.kind },
      { key: "at", label: t.stockPages.date, kind: "date", params: ["atFrom", "atTo"], get: (r) => r.at },
    ],
    [t],
  );
  const { list: stList } = useClientList<NonNullable<typeof statement.data>[number]>({ rows: statement.data, filters: stListFilters, loading: statement.isPending });
  const [sheet, setSheet] = useState<"edit" | "collect" | "opening" | "writeOff" | null>(null);
  const c = detail.data;
  if (detail.isPending || !c) return <Spinner />;
  const empty = statement.data?.length === 0;
  const exportRows = () => [
    [t.exporting.date, t.exporting.status, t.exporting.number, t.exporting.amount, t.customers.balanceAfter, t.exporting.by, t.exporting.note],
    ...(statement.data ?? []).map((l) => [stamp(l.at), t.customers.kinds[l.kind], l.number, major(l.amount), major(l.balance), l.actorName, l.note]),
  ];

  return (
    <>
      <Link to={base} className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t.customers.title}
      </Link>
      <PageHeader
        exportRows={exportRows}
        exportName={c.name}
        title={c.name}
        subtitle={c.address || undefined}
        actions={can("customers.edit") && <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setSheet("edit")}>{t.app.edit}</Button>}
      />
      <div className="flex flex-col gap-4">
        <Card className="p-5">
          <p className="text-sm text-ink-2">{c.balance < 0 ? t.customers.inCredit : t.customers.owes}</p>
          <p className={cn("text-3xl font-bold tabular-nums", c.balance > 0 ? "text-danger" : "text-ink")}>{money.format(Math.abs(c.balance))}</p>
          <p className="mt-1 text-sm text-ink-3">
            {c.creditLimit > 0 ? f(t.customers.room, { limit: money.format(c.creditLimit), room: money.format(creditRoom(c.creditLimit, c.balance)) }) : t.customers.cashOnly}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {can("debt.collect") && c.balance > 0 && <Button icon={<Banknote className="size-4" />} onClick={() => setSheet("collect")}>{t.customers.collect}</Button>}
            {c.phone && <a href={`tel:${c.phone}`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm font-medium text-ink hover:bg-surface-2"><Phone className="size-4" />{t.customers.call}</a>}
            {can("customers.credit_limit") && empty && <Button variant="secondary" onClick={() => setSheet("opening")}>{t.customers.opening}</Button>}
            {can("debt.write_off") && c.balance > 0 && <Button variant="secondary" onClick={() => setSheet("writeOff")}>{t.customers.writeOff}</Button>}
          </div>
        </Card>

        {c.openDebts.length > 0 && (
          <Card>
            <h2 className="border-b border-line px-5 py-3 font-semibold text-ink">{t.customers.openDebts}</h2>
            <div className="divide-y divide-line">
              {c.openDebts.map((d, i) => (
                <div key={i} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                  <div>
                    <p className="font-medium text-ink">{d.saleNumber ? f(t.customers.saleNo, { n: d.saleNumber }) : t.customers.kinds.OPENING}</p>
                    <p className="text-xs text-ink-3">{dateTime(d.at)}</p>
                  </div>
                  <div className="text-end">
                    <p className="font-semibold tabular-nums text-ink">{money.format(d.open)}</p>
                    {d.open < d.amount && <p className="text-xs tabular-nums text-ink-3">{f(t.customers.ofAmount, { amount: money.format(d.amount) })}</p>}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card>
          <h2 className="border-b border-line px-5 py-3 font-semibold text-ink">{t.customers.statement}</h2>
          <div className="px-5 pt-4"><FilterBar list={stList} /></div>
          {statement.isPending ? <Spinner /> : !statement.data?.length ? (
            <p className="px-5 py-6 text-center text-sm text-ink-3">{t.customers.noMoves}</p>
          ) : (
            <div className="divide-y divide-line">
              {stList.rows.map((l) => <StatementRow key={l.id} line={l} kind={l.kind} />)}
            </div>
          )}
          <div className="px-5 pb-4"><Pager list={stList} /></div>
        </Card>
      </div>
      {sheet === "edit" && <CustomerEditor draft={{ ...c, limitText: c.creditLimit ? money.toInput(c.creditLimit) : "" }} onClose={() => setSheet(null)} />}
      {sheet === "collect" && <CollectSheet customer={c} onClose={() => setSheet(null)} />}
      {(sheet === "opening" || sheet === "writeOff") && <AdjustSheet customer={c} mode={sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

function StatementRow({ line, kind }: { line: StatementLineDto; kind: DebtMoveKind }) {
  const { t, dateTime } = useI18n();
  const money = useMoney();
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
      <div className="min-w-0">
        <p className="font-medium text-ink">
          {t.customers.kinds[kind]}
          {line.number && <bdi className="ms-1 text-ink-3">#{line.number}</bdi>}
        </p>
        <p className="truncate text-xs text-ink-3">{dateTime(line.at)} · {line.actorName}{line.note && ` · ${line.note}`}</p>
      </div>
      <div className="shrink-0 text-end">
        <p className={cn("font-semibold tabular-nums", line.amount > 0 ? "text-danger" : "text-ok")}>{money.format(line.amount)}</p>
        <p className="text-xs tabular-nums text-ink-3">{money.format(line.balance)}</p>
      </div>
    </div>
  );
}

/** Money taken on account, in any mix of currencies. Same maths and same rounding as the till. */
function CollectSheet({ customer, onClose }: { customer: CustomerDetailDto; onClose(): void }) {
  const { t, f, pick } = useI18n();
  const { me } = useSession();
  const money = useMoney();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const till = useQuery({ queryKey: ["till"], queryFn: () => api.get<TillStateDto>("/sales/till"), retry: false });
  const shift = useQuery({ queryKey: ["shift", me.id], queryFn: () => api.get<ShiftDto | null>("/cash/shift") });
  const currencies = useMemo(() => pricedCurrencies(money.currencies, till.data?.rates ?? {}), [money.currencies, till.data?.rates]);
  const [amountText, setAmountText] = useState(money.toInput(customer.balance));
  const [cash, setCash] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const clientRef = useRef(crypto.randomUUID());
  const amount = money.parse(amountText);
  const baseCurrency = currencies.find((c) => c.code === money.base?.code);

  const tendered = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of currencies) {
      const v = (cash[c.code] ?? "").trim();
      if (v === "") continue;
      const n = money.parse(v, c.code);
      if (n === null) return null;
      out[c.code] = n;
    }
    return out;
  }, [cash, currencies, money]);

  const state = tendered && amount && baseCurrency ? paymentState({ totalBase: amount, baseMinorUnits: baseCurrency.minorUnits, currencies, tendered }) : null;
  const plans = state && baseCurrency ? changePlans(state.changeBase, currencies, baseCurrency.code, baseCurrency.minorUnits) : [];
  const paidUp = !!state && !state.balanceBase.isPositive();
  const tooMuch = amount !== null && amount > customer.balance;

  const collect = useMutation({
    mutationFn: () => api.post<DebtPaymentDto>(`/customers/${customer.id}/payments`, { clientRef: clientRef.current, amount, tendered, changeKind: plans[0]?.kind, note }),
    onSuccess: async (p) => {
      await qc.invalidateQueries({ queryKey: ["customers"] });
      await qc.invalidateQueries({ queryKey: ["my-day"] });
      toast("ok", f(t.customers.collected, { amount: money.format(p.amount), balance: money.format(p.balance) }));
      onClose();
    },
  });

  return (
    <Sheet
      open
      onClose={onClose}
      title={t.customers.collect}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => collect.mutate()} loading={collect.isPending} disabled={!paidUp || !amount || tooMuch || !shift.data}>{t.customers.collect}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {shift.isSuccess && !shift.data && <Alert tone="warn">{t.mobile.needShift}</Alert>}
        <Field label={t.customers.amountOff} hint={f(t.customers.owesNow, { amount: money.format(customer.balance) })} error={tooMuch ? t.fieldErrors.more_than_owed : undefined}>
          {(p) => <Input {...p} value={amountText} onChange={(e) => setAmountText(e.target.value)} dir="ltr" inputMode="decimal" className="h-12 text-xl font-semibold" />}
        </Field>
        {currencies.map((c) => (
          <Field key={c.code} label={f(t.sell.received, { currency: pick(money.byCode.get(c.code)!) })}>
            {(p) => <Input {...p} value={cash[c.code] ?? ""} onChange={(e) => setCash({ ...cash, [c.code]: e.target.value })} dir="ltr" inputMode="decimal" className="h-12 text-lg" />}
          </Field>
        ))}
        {state && !paidUp && <Alert tone="warn">{t.sell.remaining}: {money.format(state.dueIn[money.base?.code ?? ""] ?? 0)}</Alert>}
        {paidUp && plans[0] && <Alert tone="ok">{t.sell.gaveBack}: {Object.entries(plans[0].give).filter(([, n]) => n > 0).map(([code, n]) => money.format(n, code)).join(" + ")}</Alert>}
        <Field label={t.exporting.note}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {collect.isError && <Alert>{err.message(collect.error)}{err.field(collect.error, "tendered") ? ` · ${err.field(collect.error, "tendered")}` : ""}</Alert>}
      </div>
    </Sheet>
  );
}

function AdjustSheet({ customer, mode, onClose }: { customer: CustomerDetailDto; mode: "opening" | "writeOff"; onClose(): void }) {
  const { t } = useI18n();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const [amountText, setAmountText] = useState("");
  const [note, setNote] = useState("");
  const amount = money.parse(amountText);
  const save = useMutation({
    mutationFn: () => (mode === "opening" ? api.post(`/customers/${customer.id}/opening`, { amount, note }) : api.post(`/customers/${customer.id}/write-off`, { amount, reason: note })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["customers"] });
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={mode === "opening" ? t.customers.opening : t.customers.writeOff}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!amount || (mode === "writeOff" && !note.trim())}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t.exporting.amount} error={err.field(save.error, "amount")}>
          {(p) => <Input {...p} value={amountText} onChange={(e) => setAmountText(e.target.value)} dir="ltr" inputMode="decimal" autoFocus />}
        </Field>
        <Field label={mode === "writeOff" ? t.customers.reason : t.exporting.note}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}
