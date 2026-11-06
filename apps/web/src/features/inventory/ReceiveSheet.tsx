import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import type { GoodsReceiptDto, ItemDto, LocationDto, PurchaseOrderDto, ScanResultDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useDocuments } from "@/lib/documents";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Sheet } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { ItemPicker, itemLabel } from "./shared";
import { activeSuppliersQuery } from "../suppliers/PurchasesPage";

/** a typed percent ("12.5") as basis points, 0 to 100% */
const discBp = (s: string) => Math.min(10_000, Math.max(0, Math.round((Number(s) || 0) * 100)));

interface Line {
  item: ItemDto;
  packId: string;
  qty: string;
  cost: string;
  /** the supplier's discount on this line, in percent as typed */
  disc: string;
  locationId: string;
}

/**
 * Goods received from head office or a supplier. Each line: which pack (e.g. carton), how many,
 * what one pack cost, and where it goes. Cartons arrive sealed; singles arrive loose.
 */
/**
 * `purchase`: bought from a supplier on file, who must be picked; the total is added to what we owe them.
 * Otherwise the supplier is optional (head office deliveries have none).
 */
export function ReceiveSheet({ locations, onClose, purchase = false, supplierId: presetSupplier, order }: { locations: LocationDto[]; onClose(): void; purchase?: boolean; supplierId?: string; order?: PurchaseOrderDto }) {
  const { t, f, locale, pick } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const money = useMoney();
  const { docNo } = useDocuments();
  const back = locations.find((l) => l.kind === "BACKROOM") ?? locations[0];
  const canSeeSuppliers = can("suppliers.manage") || can("supplier.pay") || purchase;
  const suppliers = useQuery({ ...activeSuppliersQuery, enabled: canSeeSuppliers });
  const [supplierId, setSupplierId] = useState(order?.supplierId ?? presetSupplier ?? "");
  const [source, setSource] = useState("");
  const [reference, setReference] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  // against an order: start from what is still to come, at the agreed cost and discount
  useEffect(() => {
    if (!order) return;
    let gone = false;
    void (async () => {
      const open = order.lines.filter((l) => l.qtyPacks > l.receivedPacks);
      const found = await Promise.all(open.map((l) => api.get<ScanResultDto>(`/packs/${l.packId}`).catch(() => null)));
      if (gone) return;
      setLines(
        open.flatMap((l, i) => {
          const r = found[i];
          return r ? [{ item: r.item, packId: l.packId, qty: String(l.qtyPacks - l.receivedPacks), cost: money.toInput(Math.round(l.packCostMilli / 1000)), disc: l.discountBp ? String(l.discountBp / 100) : "", locationId: back?.id ?? "" }] : [];
        }),
      );
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id]);
  const [localError, setLocalError] = useState<string | null>(null);

  /** Suggested pack cost: the item's average unit cost × pack size, rounded to whole cents. */
  const suggestCost = (item: ItemDto, qtyBase: number) => (item.costMilli != null ? money.toInput(Math.round((item.costMilli * qtyBase) / 1000)) : "");

  /** A scanned pack (or the item's carton when picked by name); scanning it again adds one more. */
  const add = (item: ItemDto, packId?: string) => {
    const carton = item.packs.filter((p) => p.active && p.qtyBase > 1).sort((a, b) => b.qtyBase - a.qtyBase)[0];
    const pack = (packId && item.packs.find((p) => p.id === packId)) || carton || item.packs.find((p) => p.qtyBase === 1)!;
    setLines((ls) => {
      const i = ls.findIndex((l) => l.packId === pack.id);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: String((Number(l.qty) || 0) + 1) } : l));
      return [...ls, { item, packId: pack.id, qty: "1", cost: suggestCost(item, pack.qtyBase), disc: "", locationId: back?.id ?? "" }];
    });
  };
  // what the delivery costs: packs × pack cost, as typed (null while a cost is not a number)
  const totalMinor = lines.reduce<number | null>((sum, l) => {
    if (sum === null) return null;
    const c = l.cost.trim() === "" ? 0 : money.parseMilli(l.cost);
    const q = Number(l.qty) || 0;
    return c === null ? null : sum + Math.round((q * Math.round((c * (10_000 - discBp(l.disc))) / 10_000)) / 1000);
  }, 0);
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const setPack = (i: number, packId: string) =>
    setLines((ls) =>
      ls.map((l, j) => {
        if (j !== i) return l;
        const pack = l.item.packs.find((p) => p.id === packId)!;
        return { ...l, packId, cost: suggestCost(l.item, pack.qtyBase) };
      }),
    );

  const save = useMutation({
    mutationFn: (body: unknown) => api.post<GoodsReceiptDto>("/stock/receipts", body),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["stock"] });
      await qc.invalidateQueries({ queryKey: ["items"] });
      await qc.invalidateQueries({ queryKey: ["purchases"] });
      await qc.invalidateQueries({ queryKey: ["suppliers"] });
      await qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      toast("ok", f(t.inventory.receiptSaved, { n: r.number }));
      onClose();
    },
  });

  const submit = () => {
    if (lines.length === 0) return setLocalError(t.inventory.noLines);
    if (purchase && !supplierId) return setLocalError(t.purchases.pickSupplier);
    const out = [];
    for (const l of lines) {
      const pack = l.item.packs.find((p) => p.id === l.packId)!;
      const qtyPacks = Number(l.qty);
      const packCostMilli = l.cost.trim() === "" ? 0 : money.parseMilli(l.cost);
      if (!Number.isInteger(qtyPacks) || qtyPacks < 1 || packCostMilli === null) return setLocalError(t.errors.validation_failed);
      out.push({ packId: pack.id, qtyPacks, packCostMilli, discountBp: discBp(l.disc), locationId: l.locationId, form: pack.qtyBase > 1 ? "SEALED" : "LOOSE" });
    }
    setLocalError(null);
    save.mutate({ ...(supplierId ? { supplierId } : { source }), ...(order ? { purchaseOrderId: order.id } : {}), reference, note: "", lines: out });
  };

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={order ? f(t.purchaseOrders.receiveTitle, { n: docNo("purchaseOrder", order.number) }) : purchase ? t.purchases.add : t.inventory.receiveTitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t.app.cancel}
          </Button>
          {totalMinor !== null && totalMinor > 0 && <span className="me-auto text-sm text-ink-2">{t.inventory.total}: <strong className="tabular-nums text-ink">{money.format(totalMinor)}</strong></span>}
          <Button onClick={submit} loading={save.isPending}>
            {t.app.save}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {(save.isError || localError) && <Alert>{localError ?? err.message(save.error)}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          {canSeeSuppliers && (
            <Field label={purchase ? t.purchases.supplier : `${t.purchases.supplier} (${t.app.optional})`} hint={supplierId ? t.purchases.onAccountHint : undefined}>
              {(p) => (
                <Select {...p} value={supplierId} disabled={!!order} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">{purchase ? t.purchases.pickSupplier : t.purchases.noSupplier}</option>
                  {suppliers.data?.items.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {!supplierId && !purchase && (
            <Field label={t.inventory.source} hint={t.inventory.sourceHint}>
              {(p) => <Input {...p} value={source} onChange={(e) => setSource(e.target.value)} />}
            </Field>
          )}
          <Field label={`${supplierId || purchase ? t.purchases.invoiceNo : t.inventory.reference} (${t.app.optional})`}>
            {(p) => <Input {...p} value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" />}
          </Field>
        </div>

        <ItemPicker onPick={add} autoFocus />

        {lines.map((l, i) => (
          <div key={i} className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-[1fr_8rem_6rem_8rem_5rem_9rem_auto] sm:items-end">
            <p className="self-center font-medium text-ink">{itemLabel(l.item, locale)}</p>
            <Field label={t.inventory.pack}>
              {(p) => (
                <Select {...p} value={l.packId} onChange={(e) => setPack(i, e.target.value)}>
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
              {(p) => <Input {...p} value={l.cost} disabled={!can("items.cost_view")} onChange={(e) => set(i, { cost: e.target.value })} inputMode="decimal" dir="ltr" />}
            </Field>
            <Field label={t.purchases.discount}>
              {(p) => <Input {...p} value={l.disc} placeholder="0" onChange={(e) => set(i, { disc: e.target.value.replace(/[^0-9.]/g, "") })} inputMode="decimal" dir="ltr" />}
            </Field>
            <Field label={t.inventory.location}>
              {(p) => (
                <Select {...p} value={l.locationId} onChange={(e) => set(i, { locationId: e.target.value })}>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {pick(loc)}
                    </option>
                  ))}
                </Select>
              )}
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
