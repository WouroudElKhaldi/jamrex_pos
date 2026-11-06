import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShoppingBag } from "lucide-react";
import type { GoodsReceiptDto, Page, SupplierDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { fetchAllPages, stamp, useMajor } from "@/ui/export";
import { Button } from "@/ui/controls";
import { Badge, PageHeader } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { ReceiptSheet, useLocations } from "../inventory/ReceiptDetail";
import { ReceiveSheet } from "../inventory/ReceiveSheet";

export const activeSuppliersQuery = { queryKey: ["suppliers", "active-list"], queryFn: () => api.get<Page<SupplierDto>>("/suppliers?limit=100&active=yes"), staleTime: 60_000 } as const;

/** Goods bought from suppliers on file: each delivery added its cost to what we owe that supplier. */
export function PurchasesPage() {
  const { t, f, locale, number, dateTime } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const major = useMajor();
  const locations = useLocations();
  const suppliers = useQuery(activeSuppliersQuery);
  const [open, setOpen] = useState<GoodsReceiptDto | null>(null);
  const [buying, setBuying] = useState(false);
  const filters = useMemo<Filter<GoodsReceiptDto>[]>(
    () => [
      { key: "supplierId", label: t.purchases.supplier, kind: "select", options: (suppliers.data?.items ?? []).map((s) => ({ value: s.id, label: s.name })) },
      { key: "at", label: t.stockPages.date, kind: "date" },
      { key: "reference", label: t.purchases.invoiceNo, kind: "text" },
      { key: "item", label: t.stockPages.item, kind: "text" },
      { key: "number", label: "#", kind: "text", digits: true },
      { key: "actor", label: t.stockPages.by, kind: "text" },
    ],
    [t, suppliers.data],
  );
  const { list, query } = useServerList<GoodsReceiptDto>({ key: "purchases", path: "/stock/receipts?supplied=yes", filters });

  const columns: Column<GoodsReceiptDto>[] = [
    { key: "supplier", header: t.purchases.supplier, primary: true, cell: (r) => <span className="font-semibold text-ink">{r.source}</span> },
    { key: "at", header: t.stockPages.date, cell: (r) => <span className="whitespace-nowrap">{dateTime(r.at)}</span> },
    { key: "number", header: "#", cell: (r) => <span className="tabular-nums">{number(r.number)}</span> },
    { key: "reference", header: t.purchases.invoiceNo, cell: (r) => <span dir="ltr">{r.reference || "—"}</span> },
    { key: "lines", header: t.exporting.pack, cell: (r) => f(t.stockPages.lines, { n: number(r.lines.length) }) },
    { key: "by", header: t.stockPages.by, cell: (r) => r.actorName },
    { key: "pay", header: t.purchases.payStatus, cell: (r) => <PayBadge pay={r.pay} /> },
    { key: "total", header: t.inventory.total, align: "end", cell: (r) => <span className="font-semibold whitespace-nowrap tabular-nums text-ink">{money.format(r.total)}</span> },
  ];

  // one row per line: totals per supplier or item are one pivot away
  const exportRows = async () => [
    [t.exporting.number, t.stockPages.date, t.purchases.supplier, t.purchases.invoiceNo, t.stockPages.item, t.inventory.qtyPacks, t.inventory.qtyUnits, t.stockPages.cost, t.stockPages.by],
    ...(await fetchAllPages<GoodsReceiptDto>(`/stock/receipts?supplied=yes&${query()}`)).flatMap((r) =>
      r.lines.map((l) => [r.number, stamp(r.at), r.source, r.reference, locale === "ar" ? l.nameAr : l.nameEn, l.qtyPacks, l.qtyPacks * l.qtyBase, major(Math.round((l.qtyPacks * l.qtyBase * l.unitCostMilli) / 1000)), r.actorName]),
    ),
  ];

  return (
    <>
      <PageHeader
        exportRows={exportRows}
        title={t.purchases.title}
        subtitle={t.purchases.subtitle}
        actions={can("stock.receive") && <Button icon={<ShoppingBag className="size-4" />} onClick={() => setBuying(true)}>{t.purchases.add}</Button>}
      />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(r) => r.id} onRow={(r) => setOpen(r)} emptyIcon={<ShoppingBag className="size-6" />} empty={t.purchases.none} />
      {open && <ReceiptSheet receipt={open} locations={locations} onClose={() => setOpen(null)} />}
      {buying && <ReceiveSheet locations={locations} purchase onClose={() => setBuying(false)} />}
    </>
  );
}

/** Paid, part paid (with what is left) or unpaid; red once past the supplier's terms. */
export function PayBadge({ pay }: { pay: GoodsReceiptDto["pay"] }) {
  const { t, day } = useI18n();
  const money = useMoney();
  if (!pay) return <span className="text-ink-3">—</span>;
  if (pay.status === "PAID") return <Badge tone="ok">{t.purchases.paid}</Badge>;
  return (
    <span className="flex flex-col items-start gap-0.5">
      <Badge tone={pay.overdue ? "danger" : "warn"}>{pay.status === "PARTIAL" ? `${t.purchases.partial} · ${money.format(pay.left)}` : t.purchases.unpaid}</Badge>
      <span className={pay.overdue ? "text-xs text-danger" : "text-xs text-ink-3"}>{(pay.overdue ? t.purchases.overdueSince : t.purchases.dueOn).replace("{d}", day(pay.dueAt))}</span>
    </span>
  );
}
