import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gift, Printer, Receipt as ReceiptIcon, RotateCcw, Search, XCircle } from "lucide-react";
import { asBase, fromBase, returnShare, roundToStep, type SaleDto, type SaleReturnDto, type TillStateDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useDocuments } from "@/lib/documents";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { ReceiptView } from "../sell/Receipt";
import { useMajor, stamp } from "@/ui/export";

const today = () => new Intl.DateTimeFormat("en-CA").format(new Date());

function status(s: SaleDto): { label: "voided" | "returned" | "partReturned" | null; tone: "danger" | "warn" | "neutral" } {
  if (s.voided) return { label: "voided", tone: "danger" };
  const sold = s.lines.reduce((n, l) => n + l.qty, 0);
  const back = s.lines.reduce((n, l) => n + l.returnedQty, 0);
  if (back === 0) return { label: null, tone: "neutral" };
  return back >= sold ? { label: "returned", tone: "warn" } : { label: "partReturned", tone: "warn" };
}

export function SalesPage() {
  const { t, f, locale } = useI18n();
  const money = useMoney();
  const [day, setDay] = useState(today());
  const [number, setNumber] = useState("");
  const [open, setOpen] = useState<SaleDto | null>(null);
  const sales = useQuery({
    queryKey: ["sales", day, number],
    queryFn: () => api.get<SaleDto[]>(number ? `/sales?number=${encodeURIComponent(number)}` : `/sales?from=${day}&to=${day}`),
  });

  const exMajor = useMajor();
  // one row per sold line, with the receipt's details, so totals per item or cashier are one pivot away
  const exportRows = () => [
    [t.exporting.number, t.exporting.date, t.sell.cashier, t.sell.customer, t.sell.priceList, t.stockPages.item, t.sell.qty, t.sell.unitPrice, `${t.sell.discount} %`, t.sell.total, t.exporting.status],
    ...(sales.data ?? []).flatMap((s) =>
      s.lines.map((l) => [s.number, stamp(s.at), s.employeeName, s.customerName, s.priceList === "wholesale" ? t.sell.wholesale : t.sell.retail, locale === "ar" ? l.nameAr : l.nameEn, l.qty, exMajor(l.unitPrice), l.discountBp / 100, exMajor(l.lineTotal), s.voided ? t.sales.voided : ""]),
    ),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.sales.title} subtitle={t.sales.subtitle} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label={t.sales.day}>{(p) => <Input {...p} type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} dir="ltr" className="w-44" />}</Field>
        <Field label={t.sales.searchNumber}>
          {(p) => (
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
              <Input {...p} value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} inputMode="numeric" dir="ltr" className="w-44 ps-9" />
            </div>
          )}
        </Field>
      </div>
      {sales.isPending ? (
        <Spinner />
      ) : !sales.data?.length ? (
        <EmptyState icon={<ReceiptIcon className="size-6" />} title={t.sales.noSales} />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {sales.data.map((s) => {
              const st = status(s);
              return (
                <li key={s.id}>
                  <button onClick={() => setOpen(s)} className="flex w-full items-center gap-4 px-5 py-3 text-start hover:bg-surface-2">
                    <span className="w-14 font-semibold tabular-nums text-ink" dir="ltr">
                      #{s.number}
                    </span>
                    <span className="w-16 text-sm tabular-nums text-ink-2" dir="ltr">
                      {new Date(s.at).toLocaleTimeString(locale === "ar" ? "ar-LB-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-ink-2">
                      {s.employeeName} · {f(t.sales.lines, { n: s.lines.reduce((n, l) => n + l.qty, 0) })}
                    </span>
                    {s.priceList === "wholesale" && <Badge tone="warn">{t.sell.wholesale}</Badge>}
                    {st.label && <Badge tone={st.tone}>{t.sales[st.label]}</Badge>}
                    <span className={cn("w-24 text-end font-semibold tabular-nums", s.voided ? "text-ink-3 line-through" : "text-ink")}>{money.format(s.total)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {open && <SaleSheet saleId={open.id} onClose={() => setOpen(null)} />}
    </>
  );
}

export function SaleSheet({ saleId, onClose }: { saleId: string; onClose(): void }) {
  const { t, f, dateTime, locale } = useI18n();
  const { docNo } = useDocuments();
  const { can } = useSession();
  const money = useMoney();
  const sale = useQuery({ queryKey: ["sale", saleId], queryFn: () => api.get<SaleDto>(`/sales/${saleId}`) });
  const [view, setView] = useState<"detail" | "copy" | "gift" | "return" | "void">("detail");
  const s = sale.data;
  if (!s) return <Sheet open onClose={onClose} title={t.sales.title}><Spinner /></Sheet>;
  if (view === "copy" || view === "gift") return <ReceiptView sale={s} copy={view === "copy"} gift={view === "gift"} onClose={() => setView("detail")} />;
  if (view === "return") return <ReturnSheet sale={s} onClose={() => setView("detail")} />;
  if (view === "void") return <VoidSheet sale={s} onClose={() => setView("detail")} />;

  const returnable = !s.voided && s.lines.some((l) => l.returnedQty < l.qty);
  return (
    <Sheet open wide onClose={onClose} title={f(t.sell.receiptNo, { n: docNo("sale", s.number) })}>
      <div className="flex flex-col gap-5">
        <p className="text-sm text-ink-2">
          {dateTime(s.at)} · {s.employeeName}
        </p>
        {s.voided && (
          <Alert>
            {t.sales.voided}: {s.voided.reason} · {s.voided.actorName}
          </Alert>
        )}
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {s.lines.map((l) => (
            <li key={l.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 text-ink">{locale === "ar" ? l.nameAr : l.nameEn}</span>
              {l.returnedQty > 0 && <Badge tone="warn">{f(t.sales.alreadyReturned, { n: l.returnedQty })}</Badge>}
              <span className="tabular-nums text-ink-2" dir="ltr">
                {l.qty} × {money.format(l.unitPrice)}
              </span>
              <span className="w-24 text-end font-semibold tabular-nums text-ink">{money.format(l.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-ink-3">{t.sell.total}</p>
            <p className="text-xl font-bold tabular-nums text-ink">{money.format(s.total)}</p>
            {s.discount > 0 && <p className="text-xs text-ok">{t.sell.discount}: {money.format(-s.discount)}</p>}
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            {Object.entries(s.tendered).map(([c, n]) => (
              <p key={c} className="tabular-nums text-ink-2">
                {t.sales.paidWith}: <strong className="text-ink">{money.format(n, c)}</strong>
              </p>
            ))}
            {Object.entries(s.change).map(([c, n]) => (
              <p key={c} className="tabular-nums text-ink-2">
                {t.sales.change}: <strong className="text-ink">{money.format(n, c)}</strong>
              </p>
            ))}
          </div>
        </div>
        {s.returns.length > 0 && (
          <div>
            <p className="mb-1 text-sm font-medium text-ink">{t.sales.returnsOnSale}</p>
            {s.returns.map((r) => (
              <p key={r.id} className="text-sm text-ink-2">
                #{r.number} · {dateTime(r.at)} · {money.format(-r.total)}
              </p>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {can("sell.reprint") && (
            <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => setView("copy")}>
              {t.sales.reprint}
            </Button>
          )}
          <Button variant="secondary" icon={<Gift className="size-4" />} onClick={() => setView("gift")}>
            {t.sales.giftReceipt}
          </Button>
          {can("sell.return") && returnable && (
            <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => setView("return")}>
              {t.sales.returnItems}
            </Button>
          )}
          {can("sell.void") && !s.voided && s.returns.length === 0 && (
            <Button variant="ghost" className="ms-auto text-danger" icon={<XCircle className="size-4" />} onClick={() => setView("void")}>
              {t.sales.void}
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** Pick what comes back, its condition, the reason and the refund currency; shows the refund before confirming. */
function ReturnSheet({ sale, onClose }: { sale: SaleDto; onClose(): void }) {
  const { t, f, locale } = useI18n();
  const money = useMoney();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const till = useQuery({ queryKey: ["till"], queryFn: () => api.get<TillStateDto>("/sales/till") });
  const [qty, setQty] = useState<Record<string, number>>({});
  const [condition, setCondition] = useState<Record<string, "SELLABLE" | "DAMAGED">>({});
  const [reason, setReason] = useState("");
  const active = money.currencies.filter((c) => c.active);
  const [currency, setCurrency] = useState(money.base?.code ?? "USD");
  const clientRef = useRef(crypto.randomUUID());

  // the same share rule the server uses, so the preview is the refund
  const value = useMemo(() => {
    let total = 0;
    for (const l of sale.lines) {
      const q = qty[l.id] ?? 0;
      if (q > 0) total += returnShare(l, l.returnedQty, l.returnedAmount, q);
    }
    return total;
  }, [qty, sale.lines]);
  const c = active.find((x) => x.code === currency);
  const rate = c?.isBase ? 10 ** c.minorUnits : (till.data?.rates[currency] ?? 0);
  const refund = c && rate ? roundToStep(fromBase(value, c.isBase ? asBase(c) : { ...c, perBaseMajor: rate }, money.base?.minorUnits ?? 2), c.roundingStep, "nearest") : 0;

  const save = useMutation({
    mutationFn: () =>
      api.post<SaleReturnDto>("/sales/returns", {
        clientRef: clientRef.current,
        saleId: sale.id,
        reason,
        refundCurrency: currency,
        lines: sale.lines.filter((l) => (qty[l.id] ?? 0) > 0).map((l) => ({ saleLineId: l.id, qty: qty[l.id], condition: condition[l.id] ?? "SELLABLE" })),
      }),
    onSuccess: async (r) => {
      await Promise.all(["sales", "sale", "shift", "stock", "my-stock", "my-day", "customers"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast("ok", f(t.sales.returnDone, { n: r.number }));
      onClose();
    },
  });

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={f(t.sales.returnTitle, { n: sale.number })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t.app.cancel}
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={value <= 0 || !reason.trim()}>
            {t.sales.returnItems}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {save.isError && <Alert>{err.message(save.error)}{err.field(save.error, "lines") ? ` · ${err.field(save.error, "lines")}` : ""}</Alert>}
        {sale.lines.map((l) => {
          const left = l.qty - l.returnedQty;
          if (left <= 0) return null;
          return (
            <div key={l.id} className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-[1fr_8rem_12rem] sm:items-end">
              <div>
                <p className="font-medium text-ink">{locale === "ar" ? l.nameAr : l.nameEn}</p>
                <p className="text-xs text-ink-3">
                  {f(t.sales.sold, { n: l.qty })}
                  {l.returnedQty > 0 && ` · ${f(t.sales.alreadyReturned, { n: l.returnedQty })}`}
                </p>
              </div>
              <Field label={t.sales.returnQty}>
                {(p) => (
                  <Select {...p} value={qty[l.id] ?? 0} onChange={(e) => setQty({ ...qty, [l.id]: Number(e.target.value) })}>
                    {Array.from({ length: left + 1 }, (_, i) => (
                      <option key={i} value={i}>
                        {i}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={t.sales.condition}>
                {(p) => (
                  <Select {...p} value={condition[l.id] ?? "SELLABLE"} onChange={(e) => setCondition({ ...condition, [l.id]: e.target.value as "SELLABLE" | "DAMAGED" })}>
                    <option value="SELLABLE">{t.sales.sellable}</option>
                    <option value="DAMAGED">{t.sales.damaged}</option>
                  </Select>
                )}
              </Field>
            </div>
          );
        })}
        <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
          <Field label={t.sales.reason}>{(p) => <Input {...p} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <Field label={t.sales.refundIn}>
            {(p) => (
              <Select {...p} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {active.map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.symbol} {x.code}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <div className="flex items-center justify-between rounded-2xl bg-warn-soft p-4">
          <span className="text-sm text-ink-2">
            {t.sales.refundValue}: {money.format(value)}
          </span>
          <span className="text-2xl font-bold tabular-nums text-ink">
            {t.sales.refundCash}: {money.format(refund, currency)}
          </span>
        </div>
      </div>
    </Sheet>
  );
}

function VoidSheet({ sale, onClose }: { sale: SaleDto; onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const run = useMutation({
    mutationFn: () => api.post(`/sales/${sale.id}/void`, { reason }),
    onSuccess: async () => {
      await Promise.all(["sales", "sale", "shift", "stock"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast("ok", t.sell.voidDone);
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={t.sales.void}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t.app.cancel}
          </Button>
          <Button variant="danger" onClick={() => run.mutate()} loading={run.isPending} disabled={!reason.trim()}>
            {t.sales.void}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {run.isError && <Alert>{err.message(run.error)}{err.field(run.error, "_") ? ` · ${err.field(run.error, "_")}` : ""}</Alert>}
        <p className="text-sm text-ink-2">{t.sales.voidHint}</p>
        <Field label={t.sales.voidReason}>{(p) => <Input {...p} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />}</Field>
      </div>
    </Sheet>
  );
}
