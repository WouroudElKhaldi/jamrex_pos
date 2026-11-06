import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, ClipboardList, Lock, Pencil, Plus, Printer, Trash2, Truck, XCircle } from "lucide-react";
import type { ItemDto, PurchaseOrderDto, PurchaseOrderState, ScanResultDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useDocuments } from "@/lib/documents";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { fetchAllPages, stamp, useMajor } from "@/ui/export";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { A4Document } from "../documents/A4Document";
import { ItemPicker, itemLabel } from "../inventory/shared";
import { ReceiveSheet } from "../inventory/ReceiveSheet";
import { useLocations } from "../inventory/ReceiptDetail";
import { activeSuppliersQuery } from "./PurchasesPage";

const STATES: PurchaseOrderState[] = ["draft", "approved", "partial", "received", "closed", "cancelled"];
const TONE: Record<PurchaseOrderState, "brand" | "warn" | "neutral" | "danger" | "ok"> = { draft: "neutral", approved: "brand", partial: "warn", received: "ok", closed: "neutral", cancelled: "danger" };
/** a typed percent ("12.5") as basis points, 0 to 100% */
const discBp = (s: string) => Math.min(10_000, Math.max(0, Math.round((Number(s) || 0) * 100)));
/** packs × pack cost less discount, minor units */
const lineMinor = (qty: number, packCostMilli: number, bp: number) => Math.round((qty * Math.round((packCostMilli * (10_000 - bp)) / 10_000)) / 1000);

export function PurchaseOrdersPage() {
  const { t, dateTime, day } = useI18n();
  const { can } = useSession();
  const { docNo } = useDocuments();
  const money = useMoney();
  const major = useMajor();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<{ supplierId?: string } | null>(params.get("new") != null ? { supplierId: params.get("supplier") ?? undefined } : null);
  const suppliers = useQuery(activeSuppliersQuery);
  const filters = useMemo<Filter<PurchaseOrderDto>[]>(
    () => [
      { key: "at", label: t.cols.date, kind: "date" },
      { key: "number", label: t.cols.number, kind: "text", digits: true },
      { key: "supplierId", label: t.purchases.supplier, kind: "select", options: (suppliers.data?.items ?? []).map((s) => ({ value: s.id, label: s.name })) },
      { key: "state", label: t.cols.status, kind: "select", options: STATES.map((s) => ({ value: s, label: t.purchaseOrders.states[s] })) },
      { key: "actor", label: t.exporting.by, kind: "text" },
    ],
    [t, suppliers.data],
  );
  const { list, query } = useServerList<PurchaseOrderDto>({ key: "purchase-orders", path: "/purchase-orders", filters });

  const exportRows = async () => {
    const all = await fetchAllPages<PurchaseOrderDto>(`/purchase-orders?${query()}`);
    return [
      [t.exporting.number, t.exporting.date, t.purchases.supplier, t.purchaseOrders.expected, t.exporting.status, t.sell.total, t.exporting.by, t.exporting.note],
      ...all.map((o) => [docNo("purchaseOrder", o.number), stamp(o.at), o.supplierName, o.expectedOn ?? "", t.purchaseOrders.states[o.state], major(o.total), o.actorName, o.note]),
    ];
  };

  const columns: Column<PurchaseOrderDto>[] = [
    { key: "number", header: t.cols.number, primary: true, cell: (o) => <bdi className="font-semibold tabular-nums text-ink">#{docNo("purchaseOrder", o.number)}</bdi> },
    { key: "at", header: t.cols.date, cell: (o) => <span className="whitespace-nowrap">{dateTime(o.at)}</span> },
    { key: "supplier", header: t.purchases.supplier, cell: (o) => <span className="font-medium text-ink">{o.supplierName}</span> },
    { key: "expected", header: t.purchaseOrders.expected, cell: (o) => (o.expectedOn ? <span className="whitespace-nowrap">{day(o.expectedOn)}</span> : "—") },
    { key: "state", header: t.cols.status, cell: (o) => <Badge tone={TONE[o.state]}>{t.purchaseOrders.states[o.state]}</Badge> },
    { key: "total", header: t.sell.total, align: "end", cell: (o) => <span className={cn("font-semibold whitespace-nowrap tabular-nums", o.state === "cancelled" ? "text-ink-3 line-through" : "text-ink")}>{money.format(o.total)}</span> },
  ];

  const close = () => {
    setEditing(null);
    if (params.has("new")) setParams({}, { replace: true });
  };

  return (
    <>
      <PageHeader
        exportRows={exportRows}
        title={t.purchaseOrders.title}
        subtitle={t.purchaseOrders.subtitle}
        actions={can("po.create") && <Button icon={<Plus className="size-4" />} onClick={() => setEditing({})}>{t.purchaseOrders.add}</Button>}
      />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(o) => o.id} onRow={(o) => navigate(`/purchase-orders/${o.id}`)} emptyIcon={<ClipboardList className="size-6" />} empty={t.purchaseOrders.none} />
      {editing && <OrderEditor supplierId={editing.supplierId} onClose={close} onSaved={(o) => navigate(`/purchase-orders/${o.id}`)} />}
    </>
  );
}

export function PurchaseOrderPage() {
  const { id = "" } = useParams();
  const { t, f, dateTime, day, locale, number } = useI18n();
  const { can } = useSession();
  const { docNo } = useDocuments();
  const money = useMoney();
  const locations = useLocations();
  const order = useQuery({ queryKey: ["purchase-orders", "detail", id], queryFn: () => api.get<PurchaseOrderDto>(`/purchase-orders/${id}`) });
  const [sheet, setSheet] = useState<null | "edit" | "receive" | "approve" | "close" | "cancel">(null);
  const o = order.data;
  if (order.isPending || !o) return <Spinner />;
  const open = o.state === "approved" || o.state === "partial";
  const ar = locale === "ar";

  return (
    <>
      <Link to="/purchase-orders" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink print:hidden">
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t.purchaseOrders.title}
      </Link>
      <div className="print:hidden">
        <PageHeader
          title={`${t.purchaseOrders.doc} #${docNo("purchaseOrder", o.number)}`}
          subtitle={`${o.supplierName} · ${t.purchaseOrders.states[o.state]}`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>{t.sell.print}</Button>
              {o.state === "draft" && can("po.create") && <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setSheet("edit")}>{t.app.edit}</Button>}
              {o.state === "draft" && can("po.approve") && <Button icon={<CheckCircle2 className="size-4" />} onClick={() => setSheet("approve")}>{t.purchaseOrders.approve}</Button>}
              {open && can("stock.receive") && <Button icon={<Truck className="size-4" />} onClick={() => setSheet("receive")}>{t.purchaseOrders.receive}</Button>}
              {open && <Button variant="ghost" icon={<Lock className="size-4" />} onClick={() => setSheet("close")}>{t.purchaseOrders.close}</Button>}
              {(o.state === "draft" || (o.state === "approved" && o.receipts.length === 0)) && (can("po.create") || can("po.approve")) && (
                <Button variant="ghost" className="text-danger" icon={<XCircle className="size-4" />} onClick={() => setSheet("cancel")}>{t.purchaseOrders.cancel}</Button>
              )}
            </div>
          }
        />
        {o.state === "draft" && <div className="mb-4"><Alert tone="warn">{t.purchaseOrders.draftHint}</Alert></div>}
        {o.lines.some((l) => l.receivedPacks > 0) && (
          <div className="mb-4 rounded-2xl border border-line bg-surface p-4">
            <p className="mb-3 text-sm font-semibold text-ink">{t.purchaseOrders.progress}</p>
            <div className="flex flex-col gap-2">
              {o.lines.map((l) => {
                const pct = Math.min(100, Math.round((l.receivedPacks / l.qtyPacks) * 100));
                return (
                  <div key={l.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
                    <span className="truncate text-ink">{ar ? l.nameAr : l.nameEn} · {ar ? l.packAr : l.packEn}</span>
                    <span className="tabular-nums text-ink-2">{f(t.purchaseOrders.gotOf, { got: number(l.receivedPacks), of: number(l.qtyPacks) })}</span>
                    <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-line"><div className={cn("h-full rounded-full", pct >= 100 ? "bg-ok" : "bg-brand")} style={{ width: `${pct}%` }} /></div>
                  </div>
                );
              })}
            </div>
            {o.receipts.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3 text-sm">
                <span className="text-ink-3">{t.purchaseOrders.deliveries}:</span>
                {o.receipts.map((r) => (
                  <Link key={r.id} to={`/purchases?number=${r.number}`} className="rounded-lg bg-canvas px-2 py-0.5 tabular-nums text-ink hover:text-brand">
                    <bdi>#{docNo("purchase", r.number)}</bdi> · <bdi>{day(r.at)}</bdi> · <bdi>{money.format(r.total)}</bdi>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <A4Document
        title={t.purchaseOrders.doc}
        number={docNo("purchaseOrder", o.number)}
        stamp={o.state === "cancelled" || o.state === "draft" ? t.purchaseOrders.states[o.state] : null}
        meta={[
          { k: t.exporting.date, v: dateTime(o.at) },
          ...(o.expectedOn ? [{ k: t.purchaseOrders.expected, v: day(o.expectedOn) }] : []),
          { k: t.exporting.by, v: o.actorName },
          ...(o.approvedByName ? [{ k: t.purchaseOrders.approvedBy, v: o.approvedByName }] : []),
        ]}
        party={{ title: t.purchaseOrders.toSupplier, rows: [o.supplierName] }}
        lines={o.lines.map((l) => ({
          nameAr: `${l.nameAr} · ${l.packAr}`,
          nameEn: `${l.nameEn} · ${l.packEn}`,
          qty: l.qtyPacks,
          unitPrice: Math.round(l.packCostMilli / 1000),
          discountBp: l.discountBp,
          lineTotal: lineMinor(l.qtyPacks, l.packCostMilli, l.discountBp),
        }))}
        subtotal={o.total}
        discount={0}
        total={o.total}
        taxBp={0}
        note={o.note}
      />
      {sheet === "edit" && <OrderEditor order={o} onClose={() => setSheet(null)} onSaved={() => setSheet(null)} />}
      {sheet === "receive" && <ReceiveSheet locations={locations} purchase order={o} onClose={() => setSheet(null)} />}
      {(sheet === "approve" || sheet === "close" || sheet === "cancel") && <OrderAction order={o} how={sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

function OrderAction({ order, how, onClose }: { order: PurchaseOrderDto; how: "approve" | "close" | "cancel"; onClose(): void }) {
  const { t } = useI18n();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const run = useMutation({
    mutationFn: () => api.post(`/purchase-orders/${order.id}/${how}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      onClose();
    },
  });
  const label = t.purchaseOrders[how];
  return (
    <Sheet
      open
      onClose={onClose}
      title={label}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.back}</Button>
          <Button variant={how === "cancel" ? "danger" : "primary"} onClick={() => run.mutate()} loading={run.isPending}>{label}</Button>
        </>
      }
    >
      <p className="text-sm text-ink-2">{t.purchaseOrders[`${how}Hint`]}</p>
      {how === "approve" && <p className="mt-2 text-sm text-ink">{t.sell.total}: <strong className="tabular-nums">{money.format(order.total)}</strong></p>}
      {run.isError && <div className="mt-3"><Alert>{err.message(run.error)}</Alert></div>}
    </Sheet>
  );
}

interface Line {
  item: ItemDto;
  packId: string;
  qty: string;
  cost: string;
  disc: string;
}

/** New order, or a draft being changed. Lines by scan or search; scanning again adds one more. */
function OrderEditor({ order, supplierId: preset, onClose, onSaved }: { order?: PurchaseOrderDto; supplierId?: string; onClose(): void; onSaved(o: PurchaseOrderDto): void }) {
  const { t, locale, pick } = useI18n();
  const money = useMoney();
  const err = useErrorText();
  const qc = useQueryClient();
  const suppliers = useQuery(activeSuppliersQuery);
  const [supplierId, setSupplierId] = useState(order?.supplierId ?? preset ?? "");
  const [expectedOn, setExpectedOn] = useState(order?.expectedOn ?? "");
  const [note, setNote] = useState(order?.note ?? "");
  const [lines, setLines] = useState<Line[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    let gone = false;
    void Promise.all(order.lines.map((l) => api.get<ScanResultDto>(`/packs/${l.packId}`).catch(() => null))).then((found) => {
      if (gone) return;
      setLines(order.lines.flatMap((l, i) => (found[i] ? [{ item: found[i].item, packId: l.packId, qty: String(l.qtyPacks), cost: money.toInput(Math.round(l.packCostMilli / 1000)), disc: l.discountBp ? String(l.discountBp / 100) : "" }] : [])));
    });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id]);

  const suggestCost = (item: ItemDto, qtyBase: number) => (item.costMilli != null ? money.toInput(Math.round((item.costMilli * qtyBase) / 1000)) : "");
  const add = (item: ItemDto, packId?: string) => {
    const carton = item.packs.filter((p) => p.active && p.qtyBase > 1).sort((a, b) => b.qtyBase - a.qtyBase)[0];
    const pack = (packId && item.packs.find((p) => p.id === packId)) || carton || item.packs.find((p) => p.qtyBase === 1)!;
    setLines((ls) => {
      const i = ls.findIndex((l) => l.packId === pack.id);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: String((Number(l.qty) || 0) + 1) } : l));
      return [...ls, { item, packId: pack.id, qty: "1", cost: suggestCost(item, pack.qtyBase), disc: "" }];
    });
  };
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const total = lines.reduce<number | null>((sum, l) => {
    const c = l.cost.trim() === "" ? 0 : money.parseMilli(l.cost);
    return sum === null || c === null ? null : sum + lineMinor(Number(l.qty) || 0, c, discBp(l.disc));
  }, 0);

  const save = useMutation({
    mutationFn: (body: unknown) => (order ? api.put<PurchaseOrderDto>(`/purchase-orders/${order.id}`, body) : api.post<PurchaseOrderDto>("/purchase-orders", body)),
    onSuccess: async (o) => {
      await qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      onSaved(o);
      onClose();
    },
  });
  const submit = () => {
    if (!supplierId) return setLocalError(t.purchases.pickSupplier);
    if (lines.length === 0) return setLocalError(t.inventory.noLines);
    const out = [];
    for (const l of lines) {
      const qtyPacks = Number(l.qty);
      const packCostMilli = l.cost.trim() === "" ? 0 : money.parseMilli(l.cost);
      if (!Number.isInteger(qtyPacks) || qtyPacks < 1 || packCostMilli === null) return setLocalError(t.errors.validation_failed);
      out.push({ packId: l.packId, qtyPacks, packCostMilli, discountBp: discBp(l.disc) });
    }
    setLocalError(null);
    save.mutate({ supplierId, ...(expectedOn ? { expectedOn } : {}), note, lines: out });
  };

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={order ? t.purchaseOrders.edit : t.purchaseOrders.add}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          {total !== null && total > 0 && <span className="me-auto text-sm text-ink-2">{t.sell.total}: <strong className="tabular-nums text-ink">{money.format(total)}</strong></span>}
          <Button onClick={submit} loading={save.isPending}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {(save.isError || localError) && <Alert>{localError ?? err.message(save.error)}</Alert>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t.purchases.supplier}>
            {(p) => (
              <Select {...p} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">{t.purchases.pickSupplier}</option>
                {suppliers.data?.items.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={`${t.purchaseOrders.expected} (${t.app.optional})`}>
            {(p) => <Input {...p} type="date" value={expectedOn} onChange={(e) => setExpectedOn(e.target.value)} dir="ltr" />}
          </Field>
          <Field label={`${t.exporting.note} (${t.app.optional})`}>
            {(p) => <Input {...p} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />}
          </Field>
        </div>

        <ItemPicker onPick={add} autoFocus />

        {lines.map((l, i) => (
          <div key={l.packId} className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-[1fr_8rem_6rem_8rem_5rem_auto] sm:items-end">
            <p className="self-center font-medium text-ink">{itemLabel(l.item, locale)}</p>
            <Field label={t.inventory.pack}>
              {(p) => (
                <Select {...p} value={l.packId} onChange={(e) => set(i, { packId: e.target.value, cost: suggestCost(l.item, l.item.packs.find((pk) => pk.id === e.target.value)!.qtyBase) })}>
                  {l.item.packs
                    .filter((pk) => pk.active)
                    .map((pk) => (
                      <option key={pk.id} value={pk.id}>
                        {pick(pk)}
                        {pk.qtyBase > 1 ? ` (${pk.qtyBase})` : ""}
                      </option>
                    ))}
                </Select>
              )}
            </Field>
            <Field label={t.inventory.qtyPacks}>
              {(p) => <Input {...p} value={l.qty} onChange={(e) => set(i, { qty: e.target.value.replace(/\D/g, "") })} inputMode="numeric" dir="ltr" />}
            </Field>
            <Field label={`${t.inventory.packCost} (${money.base?.symbol ?? ""})`}>
              {(p) => <Input {...p} value={l.cost} onChange={(e) => set(i, { cost: e.target.value })} inputMode="decimal" dir="ltr" />}
            </Field>
            <Field label={t.purchases.discount}>
              {(p) => <Input {...p} value={l.disc} placeholder="0" onChange={(e) => set(i, { disc: e.target.value.replace(/[^0-9.]/g, "") })} inputMode="decimal" dir="ltr" />}
            </Field>
            <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="rounded-lg p-2.5 text-ink-3 hover:bg-danger-soft hover:text-danger" aria-label="remove">
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
