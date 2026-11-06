import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, FileCheck2, Printer } from "lucide-react";
import { fromBase, roundToStep, type InvoiceDetailDto, type InvoiceDto, type SaleDto } from "@pos/shared";
import { pricedCurrencies } from "../sell/cart";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useDocuments } from "@/lib/documents";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { fetchAllPages, stamp, useMajor } from "@/ui/export";
import { Button, Field, Input } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { A4Document } from "./A4Document";
import { usePriceLists } from "@/lib/priceLists";

export function InvoicesPage() {
  const { t, dateTime } = useI18n();
  const { docNo } = useDocuments();
  const money = useMoney();
  const major = useMajor();
  const navigate = useNavigate();
  const filters = useMemo<Filter<InvoiceDto>[]>(
    () => [
      { key: "at", label: t.cols.date, kind: "date" },
      { key: "number", label: t.cols.number, kind: "text", digits: true },
      { key: "saleNumber", label: t.invoices.saleNo, kind: "text", digits: true },
      { key: "customer", label: t.cols.customer, kind: "text" },
      { key: "actor", label: t.exporting.by, kind: "text" },
      { key: "total", label: t.sell.total, kind: "money" },
    ],
    [t],
  );
  const { list, query } = useServerList<InvoiceDto>({ key: "invoices", path: "/invoices", filters });

  const exportRows = async () => {
    const all = await fetchAllPages<InvoiceDto>(`/invoices?${query()}`);
    return [
      [t.exporting.number, t.exporting.date, t.invoices.saleNo, t.sell.customer, t.invoices.taxNumber, t.sell.total, t.exporting.by, t.exporting.status],
      ...all.map((i) => [docNo("invoice", i.number), stamp(i.at), docNo("sale", i.saleNumber), i.customerName, i.customerTaxNumber, major(i.total), i.actorName, i.voided ? t.sales.voided : ""]),
    ];
  };

  const columns: Column<InvoiceDto>[] = [
    { key: "number", header: t.cols.number, primary: true, cell: (i) => <bdi className="font-semibold tabular-nums text-ink">#{docNo("invoice", i.number)}</bdi> },
    { key: "at", header: t.cols.date, cell: (i) => <span className="whitespace-nowrap">{dateTime(i.at)}</span> },
    { key: "sale", header: t.invoices.saleNo, cell: (i) => <bdi className="tabular-nums">#{docNo("sale", i.saleNumber)}</bdi> },
    { key: "customer", header: t.cols.customer, cell: (i) => <span className="inline-flex items-center gap-2">{i.customerName}{i.voided && <Badge tone="danger">{t.sales.voided}</Badge>}</span> },
    { key: "total", header: t.sell.total, align: "end", cell: (i) => <span className={cn("font-semibold whitespace-nowrap tabular-nums", i.voided ? "text-ink-3 line-through" : "text-ink")}>{money.format(i.total)}</span> },
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.invoices.title} subtitle={t.invoices.subtitle} />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(i) => i.id} onRow={(i) => navigate(`/invoices/${i.id}`)} emptyIcon={<FileCheck2 className="size-6" />} empty={t.invoices.none} />
    </>
  );
}

export function InvoicePage() {
  const { id = "" } = useParams();
  const { t, dateTime } = useI18n();
  const lists = usePriceLists();
  const { docNo } = useDocuments();
  const money = useMoney();
  const invoice = useQuery({ queryKey: ["invoices", "detail", id], queryFn: () => api.get<InvoiceDetailDto>(`/invoices/${id}`) });
  const i = invoice.data;
  if (invoice.isPending || !i) return <Spinner />;
  const s = i.sale;
  // the total in the other currencies, at the rates frozen on the sale
  const others = pricedCurrencies(money.currencies, s.rates)
    .filter((c) => c.code !== money.base?.code)
    .map((c) => ({ code: c.code, amount: roundToStep(fromBase(s.total, c, money.base?.minorUnits ?? 2), c.roundingStep, "up") }));
  return (
    <>
      <Link to="/invoices" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink print:hidden">
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t.invoices.title}
      </Link>
      <div className="print:hidden">
        <PageHeader
          title={`${t.invoices.doc} #${docNo("invoice", i.number)}`}
          subtitle={`${t.invoices.saleNo} #${docNo("sale", i.saleNumber)}`}
          actions={<Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>{t.sell.print}</Button>}
        />
        {i.voided && <div className="mb-4"><Alert>{t.invoices.voidedHint}</Alert></div>}
      </div>
      <A4Document
        title={t.invoices.doc}
        number={docNo("invoice", i.number)}
        stamp={i.voided ? t.sales.voided : null}
        meta={[
          { k: t.exporting.date, v: dateTime(i.at) },
          { k: t.invoices.saleNo, v: <bdi>#{docNo("sale", i.saleNumber)}</bdi> },
          { k: t.invoices.saleDate, v: dateTime(s.at) },
          ...(s.priceList !== "retail" ? [{ k: t.sell.priceList, v: lists.nameOf(s.priceList) }] : []),
          ...(s.creditAmount > 0 ? [{ k: t.customers.onAccount, v: <MoneyCell n={s.creditAmount} /> }] : []),
        ]}
        party={{ title: t.invoices.billTo, rows: [i.customerName, i.customerAddress, i.customerPhone, i.customerTaxNumber && `${t.invoices.taxNumber}: ${i.customerTaxNumber}`] }}
        lines={s.lines}
        subtotal={s.subtotal}
        discount={s.discount}
        total={s.total}
        taxBp={s.taxBp}
        others={others}
        note={i.note}
      />
    </>
  );
}

function MoneyCell({ n }: { n: number }) {
  const money = useMoney();
  return <span className="tabular-nums">{money.format(n)}</span>;
}

/** Issue the invoice for a sale: the customer as it should be printed, prefilled from the sale. */
export function IssueInvoiceSheet({ sale, onClose }: { sale: SaleDto; onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const navigate = useNavigate();
  const [d, setD] = useState({ customerName: sale.customerName, customerAddress: "", customerPhone: "", customerTaxNumber: "", note: "" });
  const issue = useMutation({
    mutationFn: () => api.post<InvoiceDetailDto>("/invoices", { saleId: sale.id, ...d }),
    onSuccess: (inv) => navigate(`/invoices/${inv.id}`),
  });
  const field = (key: keyof typeof d, label: string, ltr = false) => (
    <Field label={label} error={err.field(issue.error, key)}>
      {(p) => <Input {...p} value={d[key]} onChange={(e) => setD({ ...d, [key]: e.target.value })} dir={ltr ? "ltr" : undefined} />}
    </Field>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title={t.invoices.issue}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => issue.mutate()} loading={issue.isPending} disabled={!d.customerName.trim() && !sale.customerId}>{t.invoices.issue}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">{sale.customerId ? t.invoices.fromCustomer : t.invoices.issueHint}</p>
        {field("customerName", t.invoices.customerName)}
        {field("customerAddress", `${t.invoices.address} (${t.app.optional})`)}
        {field("customerPhone", `${t.invoices.phone} (${t.app.optional})`, true)}
        {field("customerTaxNumber", `${t.invoices.taxNumber} (${t.app.optional})`, true)}
        {field("note", `${t.exporting.note} (${t.app.optional})`)}
        {issue.isError && <Alert>{err.message(issue.error)}</Alert>}
      </div>
    </Sheet>
  );
}
