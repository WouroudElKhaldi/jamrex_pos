import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { changePlans, creditRoom, fromBase, paymentState, roundToStep, withinLimit, type CustomerDto, type PricedCurrency, type SaleDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Input, Switch } from "@/ui/controls";
import { Alert, Sheet } from "@/ui/layout";
import { CustomerPicker } from "../customers/CustomerPicker";
import type { Cart } from "./cart";
import { usePriceLists } from "@/lib/priceLists";

/** Quick-cash buttons per currency, in minor units. */
const QUICK: Record<string, number[]> = {
  USD: [500, 1000, 2000, 5000, 10_000],
  LBP: [100_000, 500_000, 1_000_000, 5_000_000],
};

/**
 * Taking the money: any mix of currencies. Shows what's still owed in every currency (rounded up
 * to a banknote), then the ways to give change, using the shared payment maths so the till shows
 * exactly what the server will record.
 */
export function PaymentDialog({ cart, currencies, onPaid, onClose }: { cart: Cart; currencies: PricedCurrency[]; onPaid(sale: SaleDto): void; onClose(): void }) {
  const { t, f, pick } = useI18n();
  const { me, can } = useSession();
  const money = useMoney();
  const err = useErrorText();
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const lists = usePriceLists();
  const [onAccount, setOnAccount] = useState(false);
  const base = currencies.find((c) => c.code === money.base?.code) ?? currencies[0]!;
  const [text, setText] = useState<Record<string, string>>({});
  const [changeKind, setChangeKind] = useState<string | undefined>();
  // one id per checkout: a retry after a dropped connection can never charge twice
  const clientRef = useRef(crypto.randomUUID());
  const firstInput = useRef<HTMLInputElement>(null);
  useEffect(() => firstInput.current?.focus(), []);

  const tendered = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of currencies) {
      const v = (text[c.code] ?? "").trim();
      if (v === "") continue;
      const n = money.parse(v, c.code);
      if (n === null) return null;
      out[c.code] = n;
    }
    return out;
  }, [text, currencies, money]);

  const total = cart.priced.total;
  // on account: whatever isn't handed over stays on the customer's account, to the nearest cent
  const owedNow = tendered ? paymentState({ totalBase: total, baseMinorUnits: base.minorUnits, currencies, tendered }) : null;
  const credit = onAccount && customer && owedNow?.balanceBase.isPositive() ? Math.min(total, Number(owedNow.balanceBase.round())) : 0;
  const room = customer ? creditRoom(customer.creditLimit, customer.balance) : 0;
  const creditProblem = credit > room ? t.fieldErrors.credit_limit : !withinLimit(me.permissions["sell.credit"], credit) && credit > 0 ? t.fieldErrors.credit_over_own_limit : null;
  const state = tendered ? paymentState({ totalBase: total - credit, baseMinorUnits: base.minorUnits, currencies, tendered }) : null;
  const plans = state ? changePlans(state.changeBase, currencies, base.code, base.minorUnits) : [];
  const plan = plans.find((p) => p.kind === changeKind) ?? plans[0];
  const paidUp = !!state && !state.balanceBase.isPositive();

  const pay = useMutation({
    mutationFn: () =>
      api.post<SaleDto>("/sales", {
        clientRef: clientRef.current,
        lines: cart.lines.map((l) => ({ packId: l.packId, qty: l.qty, discountBp: l.discountBp })),
        discountBp: cart.discountBp,
        customerName: cart.customerName.trim(),
        customerId: customer?.id,
        creditAmount: credit,
        priceList: cart.priceList,
        tendered,
        changeKind: plan?.kind,
        expectedTotal: total,
        quoteId: cart.quoteId ?? undefined,
        couponCode: cart.coupon && cart.priced.couponOff > 0 ? cart.coupon.code : undefined,
      }),
    onSuccess: onPaid,
  });

  const add = (code: string, amount: number) => {
    const current = money.parse(text[code] ?? "", code) ?? 0;
    setText({ ...text, [code]: money.toInput(current + amount, code) });
  };
  const exact = (c: PricedCurrency) => {
    const owed = roundToStep(fromBase(total, c, base.minorUnits), c.roundingStep, "up");
    setText({ [c.code]: money.toInput(owed, c.code) });
  };

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={t.sell.payTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t.app.cancel}
          </Button>
          <Button size="lg" icon={<CheckCircle2 className="size-5" />} onClick={() => pay.mutate()} loading={pay.isPending} disabled={!paidUp || !tendered || !!creditProblem}>
            {t.sell.done}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (paidUp && tendered && !creditProblem && !pay.isPending) pay.mutate();
        }}
      >
        {pay.isError && <Alert>{err.message(pay.error)}{err.field(pay.error, "tendered") ? ` · ${err.field(pay.error, "tendered")}` : ""}</Alert>}

        <div className="rounded-2xl bg-brand-soft p-5 text-center">
          <p className="text-sm text-ink-2">{t.sell.due}</p>
          <p className="text-4xl font-bold tabular-nums text-ink">{money.format(total)}</p>
          <div className="mt-1 flex flex-wrap justify-center gap-x-4 text-lg text-ink-2">
            {currencies
              .filter((c) => c.code !== base.code)
              .map((c) => (
                <span key={c.code} className="tabular-nums">
                  {money.format(roundToStep(fromBase(total, c, base.minorUnits), c.roundingStep, "up"), c.code)}
                </span>
              ))}
          </div>
        </div>

        {can("customers.view") && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-ink">{t.sell.customer}</p>
            <CustomerPicker value={customer} onChange={(c) => { setCustomer(c); if (!c) setOnAccount(false); }} />
            {customer?.priceListId && customer.priceListId !== cart.priceList && can("sell.wholesale_price") && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
                <span className="font-medium">{f(t.sell.customerList, { list: lists.nameOf(customer.priceListId) })}</span>
                <Button size="sm" onClick={() => cart.setPriceList(customer.priceListId!)}>{t.sell.useList}</Button>
              </div>
            )}
            {customer && can("sell.credit") && (
              <>
                <Switch checked={onAccount} onChange={setOnAccount} label={t.customers.restOnAccount} disabled={room === 0} />
                <p className="text-xs text-ink-3">{room > 0 ? f(t.customers.roomLeft, { room: money.format(room) }) : t.customers.cashOnly}</p>
                {credit > 0 && <Alert tone={creditProblem ? "danger" : "warn"}>{t.customers.onAccount}: {money.format(credit)}{creditProblem ? ` · ${creditProblem}` : ""}</Alert>}
              </>
            )}
          </div>
        )}

        {currencies.map((c, i) => (
          <div key={c.code} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <label className="w-full shrink-0 text-sm font-medium text-ink sm:w-40" htmlFor={`tender-${c.code}`}>
                {f(t.sell.received, { currency: pick(money.byCode.get(c.code)!) })}
              </label>
              <Input
                id={`tender-${c.code}`}
                ref={i === 0 ? firstInput : undefined}
                value={text[c.code] ?? ""}
                onChange={(e) => setText({ ...text, [c.code]: e.target.value })}
                inputMode="decimal"
                dir="ltr"
                className="h-12 min-w-0 flex-1 text-xl font-semibold"
              />
              <Button type="button" variant="secondary" onClick={() => exact(c)}>
                {t.sell.exact}
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5 sm:ps-42">
              {(QUICK[c.code] ?? []).map((q) => (
                <button key={q} type="button" onClick={() => add(c.code, q)} className="rounded-lg border border-line px-3 py-1.5 text-sm tabular-nums text-ink-2 hover:border-brand hover:text-ink">
                  +{money.format(q, c.code)}
                </button>
              ))}
            </div>
          </div>
        ))}

        {state && (
          <div className={cn("rounded-2xl p-4", paidUp ? "bg-ok-soft" : "bg-warn-soft")}>
            {!paidUp ? (
              <>
                <p className="text-sm font-medium text-warn">{t.sell.remaining}</p>
                <div className="mt-1 flex flex-wrap gap-x-6 text-xl font-bold tabular-nums text-ink">
                  {currencies.map((c) => (
                    <span key={c.code}>{money.format(state.dueIn[c.code] ?? 0, c.code)}</span>
                  ))}
                </div>
              </>
            ) : plans.length === 0 ? (
              <p className="text-lg font-semibold text-ok">{t.sell.paidUp}</p>
            ) : (
              <>
                <p className="mb-2 text-sm font-medium text-ok">{t.sell.changeAs}</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {plans.map((p) => (
                    <button
                      key={p.kind}
                      type="button"
                      onClick={() => setChangeKind(p.kind)}
                      className={cn("rounded-xl border p-3 text-start transition", plan?.kind === p.kind ? "border-ok bg-surface" : "border-transparent bg-surface/60 hover:border-line")}
                    >
                      <p className="text-xs text-ink-3">{p.kind === "mixed" ? t.sell.changeKinds.mixed : p.kind}</p>
                      {Object.entries(p.give)
                        .filter(([, n]) => n > 0)
                        .map(([code, n]) => (
                          <p key={code} className="text-lg font-bold tabular-nums text-ink">
                            {money.format(n, code)}
                          </p>
                        ))}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
