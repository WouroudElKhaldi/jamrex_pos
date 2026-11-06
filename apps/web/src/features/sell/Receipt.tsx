import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { fromBase, includedTax, roundToStep, type SaleDto } from "@pos/shared";
import { useDocuments } from "@/lib/documents";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button } from "@/ui/controls";
import { Alert, Sheet } from "@/ui/layout";
import { printDirect, usePrinter } from "@/lib/printer";
import { pricedCurrencies } from "./cart";
import { usePriceLists } from "@/lib/priceLists";

const PX_PER_MM = 96 / 25.4;

/**
 * Prints on a page exactly as long as the receipt, the way a thermal roll works. `@page` can't say
 * "as long as the content", so the length is measured and set just for this print.
 */
function printAtLength(paper: HTMLElement | null, widthMm: number) {
  if (!paper) return window.print();
  const style = document.createElement("style");
  style.textContent = `@page { size: ${widthMm}mm ${Math.ceil(paper.getBoundingClientRect().height / PX_PER_MM) + 2}mm; margin: 0; }`;
  document.head.append(style);
  window.addEventListener("afterprint", () => style.remove(), { once: true });
  window.print();
}

/**
 * The customer receipt on screen, with a separate copy for the printer. That copy sits directly
 * under <body>, because anything inside the sheet would be cut off at the sheet's edge.
 * `copy` marks a reprint so it can never pass as a second original; `gift` leaves out every price.
 */
export function ReceiptView({ sale, onClose, copy = false, gift = false, auto = false }: { sale: SaleDto; onClose(): void; copy?: boolean; gift?: boolean; auto?: boolean }) {
  const { t, f } = useI18n();
  const { receipt, docNo } = useDocuments();
  const printer = usePrinter();
  const paper = useRef<HTMLDivElement>(null);
  const widthMm = Number(receipt.paper);
  const [printing, setPrinting] = useState(false);
  const [failed, setFailed] = useState(false);

  /** On the direct printer when this device has one, otherwise the print window. A new cash sale opens the drawer. */
  const print = async (fresh = false) => {
    if (printer.method === "browser") return printAtLength(paper.current, widthMm);
    setPrinting(true);
    setFailed(false);
    try {
      await document.fonts.ready;
      await printDirect(paper.current!, { drawer: fresh && Object.keys(sale.tendered).length > 0 });
    } catch {
      setFailed(true);
    } finally {
      setPrinting(false);
    }
  };

  // a sale just paid: print by itself if this device is set to
  const printed = useRef(false);
  useEffect(() => {
    if (!auto || !printer.auto || printed.current) return;
    printed.current = true;
    const id = setTimeout(() => void print(true), 150);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      title={f(t.sell.receiptNo, { n: docNo("sale", sale.number) })}
      footer={
        <>
          <Button variant="secondary" icon={<Printer className="size-4" />} loading={printing} onClick={() => void print()}>
            {t.sell.print}
          </Button>
          <Button size="lg" onClick={onClose} autoFocus>
            {t.sell.newSale}
          </Button>
        </>
      }
    >
      {failed && (
        <div className="mb-3">
          <Alert>
            {t.devices.printFailed}{" "}
            <button className="font-semibold underline" onClick={() => printAtLength(paper.current, widthMm)}>{t.devices.usePrintWindow}</button>
          </Alert>
        </div>
      )}
      <div className="mx-auto max-w-full rounded-md bg-white px-[4mm] py-[5mm] shadow-[var(--shadow-card)] ring-1 ring-line" style={{ width: `${widthMm}mm` }}>
        <ReceiptPaper sale={sale} copy={copy} gift={gift} />
      </div>
      {createPortal(
        <div ref={paper} className="receipt-print" style={{ width: `${widthMm}mm` }}>
          <ReceiptPaper sale={sale} copy={copy} gift={gift} />
        </div>,
        document.body,
      )}
    </Sheet>
  );
}

/** Black on white only: a thermal printer has no grey, so weight and size carry the hierarchy. */
function ReceiptPaper({ sale, copy, gift }: { sale: SaleDto; copy: boolean; gift: boolean }) {
  const { t, f, dateTime, locale, number } = useI18n();
  const lists = usePriceLists();
  const { me } = useSession();
  const money = useMoney();
  const { receipt, tax, docNo } = useDocuments();
  const header = locale === "ar" ? receipt.headerAr : receipt.headerEn;
  const footer = (locale === "ar" ? receipt.footerAr : receipt.footerEn) || t.sell.thanks;
  const branch = me.branches.find((b) => b.id === me.branchId);
  const ar = locale === "ar";
  const [mainName, otherName] = ar ? [me.business.nameAr, me.business.nameEn] : [me.business.nameEn, me.business.nameAr];
  const pieces = sale.lines.reduce((n, l) => n + l.qty, 0);
  const baseMinor = money.base?.minorUnits ?? 2;
  const others = pricedCurrencies(money.currencies, sale.rates)
    .filter((c) => c.code !== money.base?.code)
    .map((c) => ({ code: c.code, amount: roundToStep(fromBase(sale.total, c, baseMinor), c.roundingStep, "up") }));

  return (
    <div className="font-sans text-[13px] leading-snug text-black">
      <header className="text-center">
        {me.business.logo && <img src={me.business.logo} alt="" className="mx-auto mb-1.5 h-14 max-w-[60%] object-contain grayscale" />}
        <p className="text-[21px] font-bold leading-tight">{mainName}</p>
        {otherName && otherName !== mainName && <p className="text-[12px] font-medium">{otherName}</p>}
        {branch && (
          <p className="mt-1.5 text-[11.5px]">
            {branch.nameAr}
            {branch.addressAr && ` · ${branch.addressAr}`}
          </p>
        )}
        {branch?.phone && <p className="text-[12px] font-medium" dir="ltr">{branch.phone}</p>}
        {header && <p className="mt-1 whitespace-pre-line text-[11.5px]">{header}</p>}
        {tax.enabled && tax.taxNumber && <p className="text-[11px]">{ar ? tax.nameAr : tax.nameEn}: <bdi>{tax.taxNumber}</bdi></p>}
      </header>

      {(copy || gift) && <Stamp>{gift ? t.sales.giftReceipt : t.sales.copy}</Stamp>}
      {sale.voided && <Stamp>{t.sell.voided}</Stamp>}

      <section className="mt-3 flex flex-col gap-0.5 border-y-2 border-black py-2 text-[12px]">
        <Line k={t.sell.receipt} v={<bdi className="text-[14px] font-bold">#{docNo("sale", sale.number)}</bdi>} />
        <Line k={t.exporting.date} v={dateTime(sale.at)} />
        {receipt.showCashier && <Line k={t.sell.cashier} v={sale.employeeName} />}
        {sale.customerName && <Line k={t.sell.customer} v={<b>{sale.customerName}</b>} />}
        {sale.priceList !== "retail" && <p className="font-bold">{sale.priceList === "wholesale" ? t.sell.wholesaleReceipt : lists.nameOf(sale.priceList)}</p>}
      </section>

      <div className="mt-2 flex justify-between border-b border-black pb-1 text-[11.5px] font-bold">
        <span>{t.sell.itemCol}</span>
        {!gift && <span>{t.sell.amountCol}</span>}
      </div>
      <ul>
        {sale.lines.map((l, i) => {
          const [name, other] = ar ? [l.nameAr, l.nameEn] : [l.nameEn, l.nameAr];
          return (
            <li key={i} className="border-b border-dotted border-black py-1.5 last:border-b-0">
              <p className="font-semibold"><bdi>{name}</bdi></p>
              {receipt.showOtherLanguage && other && other !== name && <p className="text-[11px]"><bdi>{other}</bdi></p>}
              <div className="mt-0.5 flex items-baseline justify-between gap-3 tabular-nums">
                <span className="text-[12px]" dir="ltr">
                  {gift ? `× ${l.qty}` : `${l.qty} × ${money.format(l.unitPrice)}`}
                  {!gift && l.discountBp > 0 && ` (−${l.discountBp / 100}%)`}
                </span>
                {!gift && <span className="font-semibold">{money.format(l.lineTotal)}</span>}
              </div>
            </li>
          );
        })}
      </ul>

      {gift ? (
        <div className="border-t-2 border-black pt-1.5 text-[12px]">
          <Line k={t.sell.pieces} v={number(pieces)} />
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-0.5 border-t border-black pt-1.5 text-[12px]">
            <Line k={t.sell.pieces} v={number(pieces)} />
            {sale.discount > 0 && (
              <>
                <Line k={t.sell.subtotal} v={money.format(sale.subtotal)} />
                <Line k={t.sell.discount} v={money.format(-(sale.discount - sale.couponOff))} />
                {sale.couponOff > 0 && <Line k={`${t.coupons.one} ${sale.couponCode}`} v={money.format(-sale.couponOff)} />}
              </>
            )}
          </section>

          <section className="mt-1.5 border-y-2 border-black py-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[15px] font-bold">{t.sell.total}</span>
              <span className="text-[24px] font-bold leading-none tabular-nums">{money.format(sale.total)}</span>
            </div>
            {others.map((x) => (
              <p key={x.code} className="mt-1 text-end text-[14px] font-semibold tabular-nums">{money.format(x.amount, x.code)}</p>
            ))}
            {sale.taxBp > 0 && (
              <div className="mt-1 text-[11.5px]">
                <Line k={f(t.docs.includesTax, { name: ar ? tax.nameAr : tax.nameEn, rate: sale.taxBp / 100 })} v={money.format(includedTax(sale.total, sale.taxBp))} />
              </div>
            )}
          </section>

          <section className="mt-2 flex flex-col gap-0.5 text-[12px]">
            {Object.entries(sale.tendered).map(([code, n]) => (
              <Line key={`t-${code}`} k={t.sell.paidWith} v={money.format(n, code)} />
            ))}
            {Object.entries(sale.change).map(([code, n]) => (
              <Line key={`c-${code}`} k={t.sell.gaveBack} v={money.format(n, code)} />
            ))}
            {sale.creditAmount > 0 && <Line k={<b>{t.customers.onAccount}</b>} v={<b>{money.format(sale.creditAmount)}</b>} />}
            {receipt.showRate && Object.entries(sale.rates).map(([code, rate]) => (
              <p key={code} className="mt-1 text-center text-[11px]">{f(t.sell.rate, { rate: money.format(rate, code) })}</p>
            ))}
          </section>
        </>
      )}

      <p className="mt-3 whitespace-pre-line text-center text-[13px] font-bold">{footer}</p>
    </div>
  );
}

function Stamp({ children }: { children: ReactNode }) {
  return <p className="mt-2.5 border-2 border-black py-1 text-center text-[14px] font-bold">{children}</p>;
}

function Line({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 tabular-nums">
      <span>{k}</span>
      <span className="text-end">{v}</span>
    </div>
  );
}
