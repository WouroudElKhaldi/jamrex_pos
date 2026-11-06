import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { PURCHASE_RETURN_REASONS, type GoodsReceiptDto, type LocationDto, type PurchaseReturnDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useDocuments } from "@/lib/documents";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { fetchAllPages, stamp, useMajor } from "@/ui/export";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { useLocName, useLocations } from "../inventory/ReceiptDetail";
import { activeSuppliersQuery } from "./PurchasesPage";

/** Send goods from one purchase back to its supplier: whole packs, at most what is left of each line. */
export function ReturnToSupplierSheet({ receipt: r, locations, onClose, onDone }: { receipt: GoodsReceiptDto; locations: LocationDto[]; onClose(): void; onDone?(ret: PurchaseReturnDto): void }) {
  const { t, locale, number } = useI18n();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const locName = useLocName(locations);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<(typeof PURCHASE_RETURN_REASONS)[number]>("damaged");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const lines = r.lines.map((l) => {
    const left = l.qtyPacks - l.returnedPacks;
    const n = Math.floor(Number(qty[l.id] || 0));
    return { ...l, left, n: Number.isFinite(n) ? n : 0 };
  });
  const chosen = lines.filter((l) => l.n > 0);
  const total = Math.round(chosen.reduce((s, l) => s + l.n * l.qtyBase * l.unitCostMilli, 0) / 1000);

  const save = useMutation({
    mutationFn: () => api.post<PurchaseReturnDto>("/purchase-returns", { receiptId: r.id, reason, reference, note, lines: chosen.map((l) => ({ receiptLineId: l.id, qtyPacks: l.n })) }),
    onSuccess: async (ret) => {
      for (const key of ["purchases", "purchase-returns", "suppliers", "receipt", "stock", "items"]) await qc.invalidateQueries({ queryKey: [key] });
      onDone?.(ret);
      onClose();
    },
  });
  const submit = () => {
    setLocalError(null);
    if (chosen.length === 0) return setLocalError(t.purchaseReturns.pickSome);
    if (chosen.some((l) => l.n > l.left)) return setLocalError(t.purchaseReturns.tooMany);
    save.mutate();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      wide
      title={t.purchaseReturns.add}
      footer={
        <>
          {total > 0 && <span className="me-auto text-sm text-ink-2">{t.purchaseReturns.credit}: <strong className="tabular-nums text-ink">{money.format(total)}</strong></span>}
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={submit} loading={save.isPending}>{t.purchaseReturns.confirm}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">{t.purchaseReturns.hint.replace("{supplier}", r.source)}</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-xs text-ink-3">
              <tr>
                <th className="py-2 text-start font-medium">{t.stockPages.item}</th>
                <th className="py-2 text-start font-medium">{t.inventory.location}</th>
                <th className="py-2 text-end font-medium">{t.purchaseReturns.left}</th>
                <th className="w-28 py-2 text-end font-medium">{t.purchaseReturns.sendBack}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lines.map((l) => (
                <tr key={l.id} className={l.left === 0 ? "opacity-50" : undefined}>
                  <td className="py-2 text-ink">
                    {locale === "ar" ? l.nameAr : l.nameEn}
                    {l.qtyBase > 1 && <span className="text-xs text-ink-3"> · {number(l.qtyBase)}/{t.purchaseReturns.pack}</span>}
                  </td>
                  <td className="py-2 text-ink-2">{locName(l.locationId)}</td>
                  <td className="py-2 text-end tabular-nums">{number(l.left)}</td>
                  <td className="py-1.5 ps-3">
                    <Input
                      aria-label={t.purchaseReturns.sendBack}
                      value={qty[l.id] ?? ""}
                      onChange={(e) => setQty({ ...qty, [l.id]: e.target.value.replace(/[^0-9]/g, "") })}
                      inputMode="numeric"
                      dir="ltr"
                      placeholder="0"
                      disabled={l.left === 0}
                      className="text-end"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t.purchaseReturns.reason}>
            {(p) => (
              <Select {...p} value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
                {PURCHASE_RETURN_REASONS.map((k) => <option key={k} value={k}>{t.purchaseReturns.reasons[k]}</option>)}
              </Select>
            )}
          </Field>
          <Field label={`${t.purchaseReturns.creditNote} (${t.app.optional})`}>{(p) => <Input {...p} value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" />}</Field>
          <div className="sm:col-span-2">
            <Field label={`${t.exporting.note} (${t.app.optional})`}>{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          </div>
        </div>
        {(localError || save.isError) && <Alert>{localError ?? err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}

/** One return: what went back, from which purchase, and what came off the account. */
export function PurchaseReturnSheet({ ret: r, locations, onClose }: { ret: PurchaseReturnDto; locations: LocationDto[]; onClose(): void }) {
  const { t, locale, number, dateTime } = useI18n();
  const { can } = useSession();
  const { docNo } = useDocuments();
  const money = useMoney();
  const locName = useLocName(locations);
  return (
    <Sheet open onClose={onClose} wide title={`${t.purchaseReturns.one} ${docNo("purchaseReturn", r.number)}`}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-ink-2">
          <span>{dateTime(r.at)}</span>
          {can("suppliers.manage") || can("supplier.pay") ? <Link to={`/suppliers/${r.supplierId}`} className="font-medium text-brand hover:underline">{r.supplierName}</Link> : <span>{r.supplierName}</span>}
          <Badge>{t.purchaseReturns.reasons[r.reason]}</Badge>
          <span>{t.purchaseReturns.fromPurchase} #{number(r.receiptNumber)}</span>
          {r.reference && <span dir="ltr">{r.reference}</span>}
          <span>{r.actorName}</span>
        </div>
        {r.note && <p className="rounded-xl bg-surface-2 p-3 text-sm text-ink-2">{r.note}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="text-xs text-ink-3">
              <tr>
                <th className="py-2 text-start font-medium">{t.stockPages.item}</th>
                <th className="py-2 text-start font-medium">{t.inventory.location}</th>
                <th className="py-2 text-end font-medium">{t.inventory.qtyPacks}</th>
                <th className="py-2 text-end font-medium">{t.inventory.qtyUnits}</th>
                <th className="py-2 text-end font-medium">{t.stockPages.cost}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {r.lines.map((l, i) => {
                const units = l.qtyPacks * l.qtyBase;
                return (
                  <tr key={i}>
                    <td className="py-2 text-ink">{locale === "ar" ? l.nameAr : l.nameEn}</td>
                    <td className="py-2 text-ink-2">{locName(l.locationId)}</td>
                    <td className="py-2 text-end tabular-nums">{number(l.qtyPacks)}{l.qtyBase > 1 && <span className="text-ink-3"> × {number(l.qtyBase)}</span>}</td>
                    <td className="py-2 text-end tabular-nums">{number(units)}</td>
                    <td className="py-2 text-end tabular-nums">{money.format(Math.round((units * l.unitCostMilli) / 1000))}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-line font-semibold">
                <td className="py-2" colSpan={4}>{t.purchaseReturns.credit}</td>
                <td className="py-2 text-end tabular-nums">{money.format(r.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </Sheet>
  );
}

/** Every return to a supplier, newest first. New ones start from the purchase they came in on. */
export function PurchaseReturnsPage() {
  const { t, f, locale, number, dateTime } = useI18n();
  const { docNo } = useDocuments();
  const money = useMoney();
  const major = useMajor();
  const locations = useLocations();
  const suppliers = useQuery(activeSuppliersQuery);
  const [open, setOpen] = useState<PurchaseReturnDto | null>(null);
  const filters = useMemo<Filter<PurchaseReturnDto>[]>(
    () => [
      { key: "supplierId", label: t.purchases.supplier, kind: "select", options: (suppliers.data?.items ?? []).map((s) => ({ value: s.id, label: s.name })) },
      { key: "at", label: t.stockPages.date, kind: "date" },
      { key: "reason", label: t.purchaseReturns.reason, kind: "select", options: PURCHASE_RETURN_REASONS.map((k) => ({ value: k, label: t.purchaseReturns.reasons[k] })) },
      { key: "reference", label: t.purchaseReturns.creditNote, kind: "text" },
      { key: "number", label: "#", kind: "text", digits: true },
      { key: "actor", label: t.stockPages.by, kind: "text" },
    ],
    [t, suppliers.data],
  );
  const { list, query } = useServerList<PurchaseReturnDto>({ key: "purchase-returns", path: "/purchase-returns", filters });

  const columns: Column<PurchaseReturnDto>[] = [
    { key: "supplier", header: t.purchases.supplier, primary: true, cell: (r) => <span className="font-semibold text-ink">{r.supplierName}</span> },
    { key: "at", header: t.stockPages.date, cell: (r) => <span className="whitespace-nowrap">{dateTime(r.at)}</span> },
    { key: "number", header: "#", cell: (r) => <bdi className="tabular-nums">{docNo("purchaseReturn", r.number)}</bdi> },
    { key: "reason", header: t.purchaseReturns.reason, cell: (r) => <Badge>{t.purchaseReturns.reasons[r.reason]}</Badge> },
    { key: "from", header: t.purchaseReturns.fromPurchase, cell: (r) => <span className="tabular-nums">#{number(r.receiptNumber)}</span> },
    { key: "lines", header: t.exporting.pack, cell: (r) => f(t.stockPages.lines, { n: number(r.lines.length) }) },
    { key: "by", header: t.stockPages.by, cell: (r) => r.actorName },
    { key: "total", header: t.purchaseReturns.credit, align: "end", cell: (r) => <span className="font-semibold whitespace-nowrap tabular-nums text-ink">{money.format(r.total)}</span> },
  ];

  const exportRows = async () => [
    [t.exporting.number, t.stockPages.date, t.purchases.supplier, t.purchaseReturns.reason, t.purchaseReturns.creditNote, t.stockPages.item, t.inventory.qtyPacks, t.inventory.qtyUnits, t.stockPages.cost, t.stockPages.by],
    ...(await fetchAllPages<PurchaseReturnDto>(`/purchase-returns?${query()}`)).flatMap((r) =>
      r.lines.map((l) => [docNo("purchaseReturn", r.number), stamp(r.at), r.supplierName, t.purchaseReturns.reasons[r.reason], r.reference, locale === "ar" ? l.nameAr : l.nameEn, l.qtyPacks, l.qtyPacks * l.qtyBase, major(Math.round((l.qtyPacks * l.qtyBase * l.unitCostMilli) / 1000)), r.actorName]),
    ),
  ];

  return (
    <>
      <PageHeader
        exportRows={exportRows}
        title={t.purchaseReturns.title}
        subtitle={t.purchaseReturns.subtitle}
        actions={<Link to="/purchases" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm font-medium text-ink hover:bg-surface-2"><Undo2 className="size-4" />{t.purchaseReturns.startFromPurchase}</Link>}
      />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(r) => r.id} onRow={(r) => setOpen(r)} emptyIcon={<Undo2 className="size-6" />} empty={t.purchaseReturns.none} />
      {open && <PurchaseReturnSheet ret={open} locations={locations} onClose={() => setOpen(null)} />}
    </>
  );
}
