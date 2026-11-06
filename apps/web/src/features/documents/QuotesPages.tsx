import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, FileText, Printer, ShoppingCart, XCircle } from "lucide-react";
import type { QuoteDto, QuoteStatus } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useDocuments } from "@/lib/documents";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { fetchAllPages, stamp, useMajor } from "@/ui/export";
import { Button } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { A4Document } from "./A4Document";
import { usePriceLists } from "@/lib/priceLists";

const TONE: Record<QuoteStatus, "brand" | "warn" | "neutral" | "danger"> = { OPEN: "brand", EXPIRED: "warn", ACCEPTED: "neutral", CANCELLED: "danger" };

export function QuotesPage() {
  const { t, dateTime, day } = useI18n();
  const { docNo } = useDocuments();
  const money = useMoney();
  const major = useMajor();
  const navigate = useNavigate();
  const filters = useMemo<Filter<QuoteDto>[]>(
    () => [
      { key: "at", label: t.cols.date, kind: "date" },
      { key: "number", label: t.cols.number, kind: "text", digits: true },
      { key: "customer", label: t.cols.customer, kind: "text" },
      { key: "actor", label: t.exporting.by, kind: "text" },
      { key: "status", label: t.cols.status, kind: "select", options: (["open", "expired", "accepted", "cancelled"] as const).map((k) => ({ value: k, label: t.quotes.status[k.toUpperCase() as QuoteStatus] })) },
      { key: "total", label: t.sell.total, kind: "money" },
    ],
    [t],
  );
  const { list, query } = useServerList<QuoteDto>({ key: "quotes", path: "/quotes", filters });

  const exportRows = async () => {
    const all = await fetchAllPages<QuoteDto>(`/quotes?${query()}`);
    return [
      [t.exporting.number, t.exporting.date, t.sell.customer, t.quotes.validUntil, t.exporting.status, t.sell.total, t.exporting.by, t.exporting.note],
      ...all.map((q) => [docNo("quote", q.number), stamp(q.at), q.customerName, q.validUntil.slice(0, 10), t.quotes.status[q.status], major(q.total), q.actorName, q.note]),
    ];
  };

  const columns: Column<QuoteDto>[] = [
    { key: "number", header: t.cols.number, primary: true, cell: (q) => <bdi className="font-semibold tabular-nums text-ink">#{docNo("quote", q.number)}</bdi> },
    { key: "at", header: t.cols.date, cell: (q) => <span className="whitespace-nowrap">{dateTime(q.at)}</span> },
    { key: "customer", header: t.cols.customer, cell: (q) => q.customerName || "—" },
    { key: "valid", header: t.quotes.validUntil, cell: (q) => <span className="whitespace-nowrap">{day(q.validUntil)}</span> },
    { key: "status", header: t.cols.status, cell: (q) => <Badge tone={TONE[q.status]}>{t.quotes.status[q.status]}{q.saleNumber ? ` · #${docNo("sale", q.saleNumber)}` : ""}</Badge> },
    { key: "total", header: t.sell.total, align: "end", cell: (q) => <span className={cn("font-semibold whitespace-nowrap tabular-nums", q.status === "CANCELLED" ? "text-ink-3 line-through" : "text-ink")}>{money.format(q.total)}</span> },
  ];

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.quotes.title} subtitle={t.quotes.subtitle} />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(q) => q.id} onRow={(q) => navigate(`/quotations/${q.id}`)} emptyIcon={<FileText className="size-6" />} empty={t.quotes.none} />
    </>
  );
}

export function QuotePage() {
  const { id = "" } = useParams();
  const { t, dateTime, day } = useI18n();
  const lists = usePriceLists();
  const { can } = useSession();
  const { docNo } = useDocuments();
  const navigate = useNavigate();
  const quote = useQuery({ queryKey: ["quotes", "detail", id], queryFn: () => api.get<QuoteDto>(`/quotes/${id}`) });
  const [cancelling, setCancelling] = useState(false);
  const q = quote.data;
  if (quote.isPending || !q) return <Spinner />;
  const open = q.status === "OPEN" || q.status === "EXPIRED";

  return (
    <>
      <Link to="/quotations" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink print:hidden">
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t.quotes.title}
      </Link>
      <div className="print:hidden">
        <PageHeader
          title={`${t.quotes.doc} #${docNo("quote", q.number)}`}
          subtitle={`${t.quotes.status[q.status]}${q.saleNumber ? ` · ${t.quotes.takenBy} #${docNo("sale", q.saleNumber)}` : ""}`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>{t.sell.print}</Button>
              {open && can("sell") && <Button icon={<ShoppingCart className="size-4" />} onClick={() => navigate(`/sell?quote=${q.id}`)}>{t.quotes.openInTill}</Button>}
              {open && <Button variant="ghost" className="text-danger" icon={<XCircle className="size-4" />} onClick={() => setCancelling(true)}>{t.quotes.cancel}</Button>}
            </div>
          }
        />
        {q.status === "EXPIRED" && <div className="mb-4"><Alert tone="warn">{t.quotes.expiredHint}</Alert></div>}
      </div>
      <A4Document
        title={t.quotes.doc}
        number={docNo("quote", q.number)}
        stamp={q.status === "CANCELLED" || q.status === "EXPIRED" ? t.quotes.status[q.status] : null}
        meta={[
          { k: t.exporting.date, v: dateTime(q.at) },
          { k: t.quotes.validUntil, v: day(q.validUntil) },
          ...(q.priceList !== "retail" ? [{ k: t.sell.priceList, v: lists.nameOf(q.priceList) }] : []),
          { k: t.exporting.by, v: q.actorName },
        ]}
        party={q.customerName ? { title: t.quotes.forCustomer, rows: [q.customerName] } : null}
        lines={q.lines}
        subtotal={q.subtotal}
        discount={q.discount}
        total={q.total}
        taxBp={q.taxBp}
        note={q.note}
        footer={t.quotes.footer}
      />
      {cancelling && <CancelQuote quote={q} onClose={() => setCancelling(false)} />}
    </>
  );
}

function CancelQuote({ quote, onClose }: { quote: QuoteDto; onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const run = useMutation({
    mutationFn: () => api.post(`/quotes/${quote.id}/cancel`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["quotes"] });
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={t.quotes.cancel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.back}</Button>
          <Button variant="danger" onClick={() => run.mutate()} loading={run.isPending}>{t.quotes.cancel}</Button>
        </>
      }
    >
      <p className="text-sm text-ink-2">{t.quotes.cancelHint}</p>
      {run.isError && <div className="mt-3"><Alert>{err.message(run.error)}</Alert></div>}
    </Sheet>
  );
}
