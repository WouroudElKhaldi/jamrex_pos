import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { asBase, bestDiscount, listPrice, priceCart, type CouponRule, type DiscountRule, type RunningDiscountsDto, type PriceRulesDto, type CurrencyDto, type ItemDto, type PackDto, type PriceListKey, type PricedCart, type PricedCurrency } from "@pos/shared";

/** Every list's discount and own prices, loaded at the till (`usePriceRules`). */
const rules = new Map<string, PriceRulesDto>();
export function setPriceRules(all: PriceRulesDto[]) {
  rules.clear();
  for (const r of all) rules.set(r.id, r);
}

/** The price of a pack on a list: the list's own price for it, else retail less the list's discount. */
export const priceOf = (pack: Pick<PackDto, "id" | "price" | "wholesalePrice">, list: PriceListKey): number | null => {
  if (list === "retail") return pack.price;
  const rule = rules.get(list);
  const own = list === "wholesale" ? pack.wholesalePrice : rule?.prices[pack.id];
  return listPrice(pack.price, own, rule?.discountBp ?? 0);
};

export interface CartLine {
  packId: string;
  itemId: string;
  categoryId: string | null;
  nameAr: string;
  nameEn: string;
  packAr: string;
  packEn: string;
  qtyBase: number;
  /** the price in use, on the cart's price list */
  unitPrice: number;
  retailPrice: number;
  wholesalePrice: number | null;
  qty: number;
  /** the cashier's own line discount; an automatic one may be bigger (see `Cart.autoOf`) */
  discountBp: number;
}

export interface Cart {
  lines: CartLine[];
  discountBp: number;
  /** optional, typed by the cashier: names a held sale and is printed on the receipt */
  customerName: string;
  setCustomerName(name: string): void;
  /** retail, wholesale or a list the shop added; stays set between sales */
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
  /** the automatic discount on a line, when it beats the cashier's own */
  autoOf(line: CartLine): DiscountRule | null;
  /** a coupon the customer brought (checked by the server); it applies once the cart reaches its minimum */
  coupon: CouponRule | null;
  setCoupon(c: CouponRule | null): void;
}

export function lineFrom(item: ItemDto, pack: PackDto, qty: number, list: PriceListKey = "retail"): CartLine {
  return {
    packId: pack.id,
    itemId: item.id,
    categoryId: item.categoryId,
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
    setLines((ls) => ls.map((l) => ({ ...l, unitPrice: priceOf({ id: l.packId, price: l.retailPrice, wholesalePrice: l.wholesalePrice }, list) ?? l.retailPrice })));
  }, []);
  // automatic discounts, applied the same way the server will
  const running = useQuery({ queryKey: ["discounts", "running"], queryFn: () => api.get<RunningDiscountsDto>("/discounts/running"), staleTime: 300_000 });
  const autoOf = useCallback(
    (l: CartLine): DiscountRule | null => {
      const d = running.data;
      if (!d?.rules.length) return null;
      const best = bestDiscount({ itemId: l.itemId, categoryIds: l.categoryId ? [l.categoryId, d.parents[l.categoryId] ?? null] : [], qty: l.qty, qtyBase: l.qtyBase }, d.rules, priceList);
      return best && best.discountBp >= l.discountBp ? best : null;
    },
    [running.data, priceList],
  );
  const [coupon, setCoupon] = useState<CouponRule | null>(null);
  const priced = useMemo(() => {
    const ls = lines.map((l) => ({ ...l, discountBp: Math.max(l.discountBp, autoOf(l)?.discountBp ?? 0) }));
    const before = priceCart(ls, discountBp);
    return coupon && before.total >= coupon.minTotal ? priceCart(ls, discountBp, coupon) : before;
  }, [lines, discountBp, autoOf, coupon]);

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
    setCoupon(null);
  }, []);
  const replace = useCallback((next: CartLine[], bp: number, name = "", list: PriceListKey = "retail", quote: string | null = null) => {
    setQuoteId(quote);
    setList(list);
    setLines(next);
    setDiscountBp(bp);
    setCustomerName(name);
  }, []);

  return { lines, discountBp, customerName, setCustomerName, priceList, setPriceList, priced, add, setQty, setLineDiscount, setDiscount: setDiscountBp, remove, clear, replace, quoteId, autoOf, coupon, setCoupon };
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
