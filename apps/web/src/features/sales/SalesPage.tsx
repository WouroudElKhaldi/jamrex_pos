import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCheck2, Gift, Printer, Receipt as ReceiptIcon, RotateCcw, XCircle } from "lucide-react";
import { useNavigate } from "react-router";
import { asBase, fromBase, returnShare, roundToStep, type SaleDto, type SaleReturnDto, type TillStateDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useDocuments } from "@/lib/documents";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { useToast } from "@/ui/toast";
import { ReceiptView } from "../sell/Receipt";
import { IssueInvoiceSheet } from "../documents/InvoicesPages";
import { fetchAllPages, useMajor, stamp } from "@/ui/export";
import { usePriceLists } from "@/lib/priceLists";

function status(s: SaleDto): { label: "voided" | "returned" | "partReturned" | null; tone: "danger" | "warn" | "neutral" } {
  if (s.voided) return { label: "voided", tone: "danger" };
  const sold = s.lines.reduce((n, l) => n + l.qty, 0);
  const back = s.lines.reduce((n, l) => n + l.returnedQty, 0);
  if (back === 0) return { label: null, tone: "neutral" };
  return back >= sold ? { label: "returned", tone: "warn" } : { label: "partReturned", tone: "warn" };
}

export function SalesPage() {
  const { t, f, pick, locale, dateTime } = useI18n();
  const lists = usePriceLists();
  const { docNo } = useDocuments();
  const money = useMoney();
  const [open, setOpen] = useState<SaleDto | null>(null);
  const filters = useMemo<Filter<SaleDto>[]>(
    () => [
      { key: "at", label: t.cols.date, kind: "date" },
      { key: "number", label: t.sales.searchNumber, kind: "text", digits: true },
      { key: "customer", label: t.cols.customer, kind: "text" },
      { key: "employee", label: t.cols.cashier, kind: "text" },
      { key: "status", label: t.cols.status, kind: "select", options: [{ value: "clean", label: t.cols.clean }, { value: "partial", label: t.sales.partReturned }, { value: "full", label: t.sales.returned }, { value: "voided", label: t.sales.voided }] },
      { key: "credit", label: t.cols.payment, kind: "select", options: [{ value: "yes", label: t.cols.onCredit }, { value: "no", label: t.cols.paid }] },
      { key: "priceList", label: t.sell.priceList, kind: "select", options: lists.all.map((l) => ({ value: l.id, label: pick(l) })) },
      { key: "total", label: t.sell.total, kind: "money" },
    ],
    [t, pick, lists.all],
  );
  const { list, query } = useServerList<SaleDto>({ key: "sales", path: "/sales", filters });

  const exMajor = useMajor();
  // one row per sold line, with the receipt's details, so totals per item or cashier are one pivot away
  const exportRows = async () => {
    const all = await fetchAllPages<SaleDto>(`/sales?${query()}`);
    return [
      [t.exporting.number, t.exporting.date, t.sell.cashier, t.sell.customer, t.sell.priceList, t.stockPages.item, t.sell.qty, t.sell.unitPrice, `${t.sell.discount} %`, t.sell.total, t.exporting.status],
      ...all.flatMap((s) =>
        s.lines.map((l) => [s.number, stamp(s.at), s.employeeName, s.customerName, lists.nameOf(s.priceList), locale === "ar" ? l.nameAr : l.nameEn, l.qty, exMajor(l.unitPrice), l.discountBp / 100, exMajor(l.lineTotal), s.voided ? t.sales.voided : ""]),
      ),
    ];
  };

  const columns: Column<SaleDto>[] = [
    { key: "number", header: t.cols.number, primary: true, cell: (s) => <bdi className="font-semibold tabular-nums text-ink">#{docNo("sale", s.number)}</bdi> },
    { key: "at", header: t.cols.date, cell: (s) => <span className="whitespace-nowrap">{dateTime(s.at)}</span> },
    { key: "employee", header: t.cols.cashier, cell: (s) => s.employeeName },
    { key: "customer", header: t.cols.customer, cell: (s) => s.customerName || "—" },
    { key: "qty", header: t.cols.qty, cell: (s) => f(t.sales.lines, { n: s.lines.reduce((n, l) => n + l.qty, 0) }) },
    {
      key: "status",
      header: t.cols.status,
      cell: (s) => {
        const st = status(s);
        if (!st.label && s.priceList === "retail" && s.creditAmount === 0) return <span className="text-ink-3">—</span>;
        return (
          <span className="inline-flex flex-wrap justify-end gap-1 @3xl:justify-start">
            {s.priceList !== "retail" && <Badge tone="warn">{lists.nameOf(s.priceList)}</Badge>}
            {s.creditAmount > 0 && <Badge tone="brand">{t.cols.onCredit}</Badge>}
            {st.label && <Badge tone={st.tone}>{t.sales[st.label]}</Badge>}
          </span>
        );
      },
    },
    { key: "total", header: t.sell.total, align: "end", cell: (s) => <span className={cn("font-semibold whitespace-nowrap tabular-nums", s.voided ? "text-ink-3 line-through" : "text-ink")}>{money.format(s.total)}</span> },
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.sales.title} subtitle={t.sales.subtitle} />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(s) => s.id} onRow={(s) => setOpen(s)} emptyIcon={<ReceiptIcon className="size-6" />} empty={t.sales.noSales} />
      {open && <SaleSheet saleId={open.id} onClose={() => setOpen(null)} />}
    </>
  );
}

/** What came back on this sale, return by return, and whether anything is still with the customer. */
function ReturnsOnSale({ sale }: { sale: SaleDto }) {
  const { t, f, dateTime, locale, number } = useI18n();
  const { docNo } = useDocuments();
  const money = useMoney();
  const st = status(sale);
  const sold = sale.lines.reduce((n, l) => n + l.qty, 0);
  const back = sale.lines.reduce((n, l) => n + l.returnedQty, 0);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-ink">{t.sales.returnsOnSale}</h3>
        {st.label && <Badge tone={st.tone}>{t.sales[st.label]}</Badge>}
        <span className="ms-auto text-xs text-ink-3 tabular-nums">{f(t.cols.backOfSold, { back: number(back), sold: number(sold) })}</span>
      </div>
      {sale.returns.map((r) => (
        <div key={r.id} className="rounded-2xl border border-line">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-2.5 text-sm">
            <bdi className="font-semibold text-ink">#{docNo("return", r.number)}</bdi>
            <span className="text-ink-2">{dateTime(r.at)}</span>
            <span className="text-ink-2">{r.employeeName}</span>
            <span className="ms-auto font-semibold whitespace-nowrap tabular-nums text-danger">{money.format(-r.total)}</span>
          </div>
          <ul className="divide-y divide-line">
            {r.lines.map((l) => (
              <li key={l.saleLineId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                <span className="min-w-0 flex-1 basis-40 text-ink">{locale === "ar" ? l.nameAr : l.nameEn}</span>
                <Badge tone={l.condition === "DAMAGED" ? "danger" : "ok"}>{l.condition === "DAMAGED" ? t.sales.damaged : t.sales.sellable}</Badge>
                <span className="tabular-nums text-ink-2" dir="ltr">× {number(l.qty)}</span>
                <span className="w-20 text-end tabular-nums text-ink-2">{money.format(l.amount)}</span>
              </li>
            ))}
          </ul>
          {r.reason && <p className="border-t border-line px-4 py-2 text-sm text-ink-2">{t.sales.reason}: {r.reason}</p>}
        </div>
      ))}
    </section>
  );
}

export function SaleSheet({ saleId, onClose }: { saleId: string; onClose(): void }) {
  const { t, f, dateTime, locale } = useI18n();
  const { docNo } = useDocuments();
  const { can } = useSession();
  const money = useMoney();
  const sale = useQuery({ queryKey: ["sale", saleId], queryFn: () => api.get<SaleDto>(`/sales/${saleId}`) });
  const [view, setView] = useState<"detail" | "copy" | "gift" | "return" | "void" | "invoice">("detail");
  const invoice = useQuery({ queryKey: ["invoices", "for-sale", saleId], queryFn: () => api.get<{ invoice: { id: string; number: number } | null }>(`/invoices/for-sale/${saleId}`), enabled: can("sales.invoice") });
  const navigate = useNavigate();
  const s = sale.data;
  if (!s) return <Sheet open onClose={onClose} title={t.sales.title}><Spinner /></Sheet>;
  if (view === "copy" || view === "gift") return <ReceiptView sale={s} copy={view === "copy"} gift={view === "gift"} onClose={() => setView("detail")} />;
  if (view === "return") return <ReturnSheet sale={s} onClose={() => setView("detail")} />;
  if (view === "void") return <VoidSheet sale={s} onClose={() => setView("detail")} />;
  if (view === "invoice") return <IssueInvoiceSheet sale={s} onClose={() => setView("detail")} />;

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
        {s.returns.length > 0 && <ReturnsOnSale sale={s} />}
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {can("sell.reprint") && (
            <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => setView("copy")}>
              {t.sales.reprint}
            </Button>
          )}
          <Button variant="secondary" icon={<Gift className="size-4" />} onClick={() => setView("gift")}>
            {t.sales.giftReceipt}
          </Button>
          {can("sales.invoice") && invoice.data?.invoice && (
            <Button variant="secondary" icon={<FileCheck2 className="size-4" />} onClick={() => navigate(`/invoices/${invoice.data!.invoice!.id}`)}>
              {f(t.invoices.view, { n: docNo("invoice", invoice.data.invoice.number) })}
            </Button>
          )}
          {can("sales.invoice") && invoice.data && !invoice.data.invoice && !s.voided && (
            <Button variant="secondary" icon={<FileCheck2 className="size-4" />} onClick={() => setView("invoice")}>
              {t.invoices.issue}
            </Button>
          )}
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
