import { useEffect } from "react";
import { Printer } from "lucide-react";
import type { SaleDto } from "@pos/shared";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button } from "@/ui/controls";
import { Sheet } from "@/ui/layout";

/**
 * The customer receipt, laid out for 80 mm thermal paper. Printing goes through the browser for
 * now (the fallback in the design); the local printer helper will print the same content.
 * Arabic lines come first; English follows on 80 mm.
 */
/** `copy` marks a reprint so it can never pass as a second original; `gift` leaves out every price. */
export function ReceiptView({ sale, onClose, copy = false, gift = false }: { sale: SaleDto; onClose(): void; copy?: boolean; gift?: boolean }) {
  const { t, f, dateTime } = useI18n();
  const { me } = useSession();
  const money = useMoney();
  const branch = me.branches.find((b) => b.id === me.branchId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <Sheet
      open
      onClose={onClose}
      title={f(t.sell.receiptNo, { n: sale.number })}
      footer={
        <>
          <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>
            {t.sell.print}
          </Button>
          <Button size="lg" onClick={onClose} autoFocus>
            {t.sell.newSale}
          </Button>
        </>
      }
    >
      <div className="receipt mx-auto w-[80mm] max-w-full rounded-xl border border-line bg-white p-4 font-sans text-[13px] leading-snug text-black">
        <div className="text-center">
          <p className="text-base font-bold">{me.business.nameAr}</p>
          <p className="text-xs">{me.business.nameEn}</p>
          {branch && (
            <p className="mt-1 text-xs">
              {branch.nameAr}
              {branch.addressAr && ` · ${branch.addressAr}`}
              {branch.phone && <span dir="ltr"> · {branch.phone}</span>}
            </p>
          )}
        </div>
        {(copy || gift) && <p className="mt-2 text-center text-sm font-bold">*** {gift ? t.sales.giftReceipt : t.sales.copy} ***</p>}
        <div className="my-2 border-t border-dashed border-black" />
        <div className="flex justify-between text-xs">
          <span>
            {t.sell.receipt} <span dir="ltr">#{sale.number}</span>
          </span>
          <span dir="ltr">{dateTime(sale.at)}</span>
        </div>
        <p className="text-xs">
          {t.sell.cashier}: {sale.employeeName}
        </p>
        {sale.priceList === "wholesale" && <p className="text-xs font-bold">{t.sell.wholesaleReceipt}</p>}
        {sale.customerName && (
          <p className="text-xs font-semibold">
            {t.sell.customer}: {sale.customerName}
          </p>
        )}
        <div className="my-2 border-t border-dashed border-black" />
        {sale.lines.map((l, i) => (
          <div key={i} className="mb-1.5">
            <p className="font-medium">{l.nameAr}</p>
            <p className="text-[11px] text-neutral-600" dir="ltr">
              {l.nameEn}
            </p>
            {gift ? (
              <p className="tabular-nums" dir="ltr">× {l.qty}</p>
            ) : (
              <div className="flex justify-between tabular-nums">
                <span dir="ltr">
                  {l.qty} × {money.format(l.unitPrice)}
                  {l.discountBp > 0 && ` −${l.discountBp / 100}%`}
                </span>
                <span>{money.format(l.lineTotal)}</span>
              </div>
            )}
          </div>
        ))}
        <div className="my-2 border-t border-dashed border-black" />
        {!gift && (<>
        {sale.discount > 0 && (
          <>
            <Row k={t.sell.subtotal} v={money.format(sale.subtotal)} />
            <Row k={t.sell.discount} v={money.format(-sale.discount)} />
          </>
        )}
        <div className="flex justify-between text-base font-bold tabular-nums">
          <span>{t.sell.total}</span>
          <span>{money.format(sale.total)}</span>
        </div>
        {Object.entries(sale.rates).map(([code, rate]) => (
          <Row key={code} k={f(t.sell.rate, { rate: money.format(rate, code) })} v="" />
        ))}
        <div className="my-2 border-t border-dashed border-black" />
        {Object.entries(sale.tendered).map(([code, n]) => (
          <Row key={`t-${code}`} k={t.sell.paidWith} v={money.format(n, code)} />
        ))}
        {Object.entries(sale.change).map(([code, n]) => (
          <Row key={`c-${code}`} k={t.sell.gaveBack} v={money.format(n, code)} />
        ))}
        </>)}
        {sale.voided && <p className="mt-2 text-center text-base font-bold">*** {t.sell.voided} ***</p>}
        <div className="my-2 border-t border-dashed border-black" />
        <p className="text-center text-xs">{t.sell.thanks}</p>
      </div>
    </Sheet>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between text-xs tabular-nums">
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}
