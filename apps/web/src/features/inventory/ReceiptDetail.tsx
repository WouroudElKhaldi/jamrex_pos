import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import type { GoodsReceiptDto, LocationDto } from "@pos/shared";
import { api } from "@/lib/api";
import { Button } from "@/ui/controls";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Badge, Sheet } from "@/ui/layout";
import { locationsQuery } from "./shared";
import { ReturnToSupplierSheet } from "../suppliers/PurchaseReturns";
import { PayBadge } from "../suppliers/PurchasesPage";

export function useLocations() {
  const { me } = useSession();
  const q = useQuery(locationsQuery(me.branchId));
  return useMemo(() => q.data?.filter((l) => l.active) ?? [], [q.data]);
}

export function useLocName(locations: LocationDto[]) {
  const { pick } = useI18n();
  return (id: string) => {
    const l = locations.find((x) => x.id === id);
    return l ? pick(l) : "—";
  };
}

/** One delivery: what came, how many units, where it went and what it cost. */
export function ReceiptSheet({ receipt: given, locations, onClose }: { receipt: GoodsReceiptDto; locations: LocationDto[]; onClose(): void }) {
  const { t, f, locale, number, dateTime } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const locName = useLocName(locations);
  // the list row may be older than a return made since: read it fresh
  const fresh = useQuery({ queryKey: ["receipt", given.id], queryFn: () => api.get<GoodsReceiptDto>(`/stock/receipts/${given.id}`), initialData: given, staleTime: 0 });
  const r = fresh.data;
  const [returning, setReturning] = useState(false);
  const canReturn = !!r.supplierId && can("supplier.return") && r.lines.some((l) => l.qtyPacks > l.returnedPacks);
  if (returning) return <ReturnToSupplierSheet receipt={r} locations={locations} onClose={() => setReturning(false)} />;
  return (
    <Sheet
      open
      onClose={onClose}
      title={f(t.stockPages.receiptNo, { n: number(r.number) })}
      wide
      footer={canReturn ? <Button variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => setReturning(true)}>{t.purchaseReturns.add}</Button> : undefined}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-ink-2">
          <span>{dateTime(r.at)}</span>
          {r.supplierId && (can("suppliers.manage") || can("supplier.pay")) ? (
            <Link to={`/suppliers/${r.supplierId}`} className="font-medium text-brand hover:underline">{r.source}</Link>
          ) : (
            r.source && <span>{r.source}</span>
          )}
          {r.supplierId && <PayBadge pay={r.pay} />}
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
                    <td className="py-2 text-end tabular-nums">
                      {number(l.qtyPacks)}{l.qtyBase > 1 && <span className="text-ink-3"> × {number(l.qtyBase)}</span>}
                      {l.returnedPacks > 0 && <span className="block text-xs text-danger">−{number(l.returnedPacks)} {t.purchaseReturns.returnedShort}</span>}
                    </td>
                    <td className="py-2 text-end tabular-nums">{number(units)}</td>
                    <td className="py-2 text-end tabular-nums">{money.format(Math.round((units * l.unitCostMilli) / 1000))}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-line font-semibold">
                <td className="py-2" colSpan={4}>{t.inventory.total}</td>
                <td className="py-2 text-end tabular-nums">{money.format(r.total)}</td>
              </tr>
              {r.returned > 0 && (
                <tr className="text-danger">
                  <td className="py-1" colSpan={4}>{t.purchaseReturns.returnedTotal}</td>
                  <td className="py-1 text-end tabular-nums">−{money.format(r.returned)}</td>
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      </div>
    </Sheet>
  );
}
