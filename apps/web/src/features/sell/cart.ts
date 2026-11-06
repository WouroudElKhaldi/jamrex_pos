import { useCallback, useMemo, useState } from "react";
import { asBase, priceCart, type CurrencyDto, type ItemDto, type PackDto, type PriceListKey, type PricedCart, type PricedCurrency } from "@pos/shared";

/** The price of a pack on a list: wholesale falls back to retail when the pack has no wholesale price. */
export const priceOf = (pack: Pick<PackDto, "price" | "wholesalePrice">, list: PriceListKey): number | null =>
  list === "wholesale" ? (pack.wholesalePrice ?? pack.price) : pack.price;

export interface CartLine {
  packId: string;
  itemId: string;
  nameAr: string;
  nameEn: string;
  packAr: string;
  packEn: string;
  qtyBase: number;
  /** the price in use (retail or wholesale, as the cart is set) */
  unitPrice: number;
  retailPrice: number;
  wholesalePrice: number | null;
  qty: number;
  discountBp: number;
}

export interface Cart {
  lines: CartLine[];
  discountBp: number;
  /** optional, typed by the cashier: names a held sale and is printed on the receipt */
  customerName: string;
  setCustomerName(name: string): void;
  /** retail (the shop's prices) or wholesale (a distributor selling to shops); stays set between sales */
  priceList: PriceListKey;
  setPriceList(list: PriceListKey): void;
  priced: PricedCart;
  /** adds a pack; the same pack again just raises its quantity */
  add(item: ItemDto, pack: PackDto, qty?: number): void;
  setQty(packId: string, qty: number): void;
  setLineDiscount(packId: string, bp: number): void;
  setDiscount(bp: number): void;
  remove(packId: string): void;
  clear(): void;
  replace(lines: CartLine[], discountBp: number, customerName?: string, priceList?: PriceListKey, quoteId?: string | null): void;
  /** the quotation this cart was opened from; the sale marks it accepted */
  quoteId: string | null;
}

export function lineFrom(item: ItemDto, pack: PackDto, qty: number, list: PriceListKey = "retail"): CartLine {
  return {
    packId: pack.id,
    itemId: item.id,
    nameAr: [item.nameAr, item.sizeAr, item.variantAr].filter(Boolean).join(" · "),
    nameEn: [item.nameEn, item.sizeEn, item.variantEn].filter(Boolean).join(" · "),
    packAr: pack.qtyBase > 1 ? pack.nameAr : "",
    packEn: pack.qtyBase > 1 ? pack.nameEn : "",
    qtyBase: pack.qtyBase,
    unitPrice: priceOf(pack, list) ?? 0,
    retailPrice: pack.price ?? 0,
    wholesalePrice: pack.wholesalePrice,
    qty,
    discountBp: 0,
  };
}

/** The till's cart, priced live with the same shared function the server uses to check it. */
export function useCart(): Cart {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [discountBp, setDiscountBp] = useState(0);
  const [customerName, setCustomerName] = useState("");
  const [priceList, setList] = useState<PriceListKey>("retail");
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const setPriceList = useCallback((list: PriceListKey) => {
    setList(list);
    setLines((ls) => ls.map((l) => ({ ...l, unitPrice: list === "wholesale" ? (l.wholesalePrice ?? l.retailPrice) : l.retailPrice })));
  }, []);
  const priced = useMemo(() => priceCart(lines, discountBp), [lines, discountBp]);

  const add = useCallback((item: ItemDto, pack: PackDto, qty = 1) => {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.packId === pack.id);
      if (i < 0) return [...ls, lineFrom(item, pack, qty, priceList)];
      // move the line to the end, so the last scanned item is always at the bottom of the list
      const next = { ...ls[i]!, qty: ls[i]!.qty + qty };
      return [...ls.slice(0, i), ...ls.slice(i + 1), next];
    });
  }, [priceList]);
  const setQty = useCallback((packId: string, qty: number) => {
    setLines((ls) => (qty <= 0 ? ls.filter((l) => l.packId !== packId) : ls.map((l) => (l.packId === packId ? { ...l, qty: Math.min(qty, 100_000) } : l))));
  }, []);
  const setLineDiscount = useCallback((packId: string, bp: number) => setLines((ls) => ls.map((l) => (l.packId === packId ? { ...l, discountBp: bp } : l))), []);
  const remove = useCallback((packId: string) => setLines((ls) => ls.filter((l) => l.packId !== packId)), []);
  const clear = useCallback(() => {
    setLines([]);
    setDiscountBp(0);
    setCustomerName("");
    setQuoteId(null);
  }, []);
  const replace = useCallback((next: CartLine[], bp: number, name = "", list: PriceListKey = "retail", quote: string | null = null) => {
    setQuoteId(quote);
    setList(list);
    setLines(next);
    setDiscountBp(bp);
    setCustomerName(name);
  }, []);

  return { lines, discountBp, customerName, setCustomerName, priceList, setPriceList, priced, add, setQty, setLineDiscount, setDiscount: setDiscountBp, remove, clear, replace, quoteId };
}

/** Accepted currencies with today's rates, in the shape the shared money code expects. */
export function pricedCurrencies(currencies: CurrencyDto[], rates: Record<string, number>): PricedCurrency[] {
  return currencies
    .filter((c) => c.active && (c.isBase || rates[c.code]))
    .map((c) => {
      const spec = { code: c.code, minorUnits: c.minorUnits, roundingStep: c.roundingStep };
      return c.isBase ? asBase(spec) : { ...spec, perBaseMajor: rates[c.code]! };
    });
}
