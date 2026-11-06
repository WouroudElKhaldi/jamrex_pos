import { z } from "zod";
import { cashAmount } from "./cash.js";
import { amountFilter, currencyCode, dayFilter, id, optionalText, pagedQuery, text, textFilter } from "./common.js";

const bp = z.number().int().min(0).max(10_000);

export const saleLineInput = z.object({
  packId: id,
  qty: z.number().int().min(1).max(100_000),
  discountBp: bp.default(0),
});
export type SaleLineInput = z.infer<typeof saleLineInput>;

/** a price list's id: "retail", "wholesale" or one the shop added */
export const priceListKey = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/).default("retail");

export const saleInput = z
  .object({
    /** random id from the till for this checkout; a retry with the same id returns the first sale */
    clientRef: z.string().uuid(),
    lines: z.array(saleLineInput).min(1).max(300),
    discountBp: bp.default(0),
    /** optional, typed by the cashier; shown on the receipt */
    customerName: optionalText(60),
    /** a customer on file: needed for anything left on their account */
    customerId: id.optional(),
    /** base minor units left on the customer's account; the rest is paid now (needs sell.credit) */
    creditAmount: z.number().int().min(0).max(2_000_000_000).default(0),
    /** any list but retail needs the sell.wholesale_price permission */
    priceList: priceListKey,
    tendered: z.record(currencyCode, cashAmount),
    /** which change plan the cashier picked: a currency code or "mixed" */
    changeKind: z.string().max(10).optional(),
    /**
     * prices the till showed (base minor units); the server refuses the sale if its own total
     * differs, so a stale screen never charges a price nobody saw
     */
    expectedTotal: z.number().int().min(0),
    /** the quotation this sale takes up; it's marked accepted */
    quoteId: id.optional(),
    /** a coupon the customer brought; the server checks it again */
    couponCode: z.string().trim().min(1).max(24).optional(),
  })
  .refine((s) => Object.values(s.tendered).some((n) => n > 0) || s.expectedTotal === 0 || s.creditAmount >= s.expectedTotal, { message: "nothing_tendered", path: ["tendered"] })
  .refine((s) => s.creditAmount === 0 || !!s.customerId, { message: "credit_needs_customer", path: ["customerId"] })
  .refine((s) => s.creditAmount <= s.expectedTotal, { message: "credit_over_total", path: ["creditAmount"] });
export type SaleInput = z.infer<typeof saleInput>;

export const voidInput = z.object({ reason: text(200) });
export type VoidInput = z.infer<typeof voidInput>;

export const holdInput = z.object({
  label: optionalText(60),
  cart: z.array(saleLineInput).min(1).max(300),
  discountBp: bp.default(0),
  priceList: priceListKey,
});
export type HoldInput = z.infer<typeof holdInput>;

export const salesQuery = z.object({
  ...pagedQuery,
  shiftId: id.optional(),
  from: dayFilter,
  to: dayFilter,
  number: z.coerce.number().int().min(1).optional(),
  customer: textFilter,
  employee: textFilter,
  /** clean: nothing happened to it · partial/full: how much came back */
  status: z.enum(["clean", "voided", "partial", "full"]).optional(),
  credit: z.enum(["yes", "no"]).optional(),
  priceList: z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/).optional(),
  totalMin: amountFilter,
  totalMax: amountFilter,
});
export type SalesQuery = z.infer<typeof salesQuery>;

export const returnsQuery = z.object({
  ...pagedQuery,
  from: dayFilter,
  to: dayFilter,
  number: z.coerce.number().int().min(1).optional(),
  saleNumber: z.coerce.number().int().min(1).optional(),
  /** an item's name, code or barcode text */
  item: textFilter,
  customer: textFilter,
  employee: textFilter,
  reason: textFilter,
  /** full: all the sold goods have come back · partial: some are still with the customer */
  scope: z.enum(["full", "partial"]).optional(),
  condition: z.enum(["SELLABLE", "DAMAGED"]).optional(),
  totalMin: amountFilter,
  totalMax: amountFilter,
});
export type ReturnsQuery = z.infer<typeof returnsQuery>;

export const returnInput = z.object({
  clientRef: z.string().uuid(),
  saleId: id,
  reason: text(200),
  /** the currency the refund is handed back in */
  refundCurrency: currencyCode,
  lines: z
    .array(z.object({ saleLineId: id, qty: z.number().int().min(1).max(100_000), condition: z.enum(["SELLABLE", "DAMAGED"]) }))
    .min(1)
    .max(300)
    .refine((ls) => new Set(ls.map((l) => l.saleLineId)).size === ls.length, "duplicate_line"),
});
export type ReturnInput = z.infer<typeof returnInput>;

/**
 * The value of `qty` packs out of a sale line, so that returning a line in several goes always
 * adds up to exactly what was paid for it: the last return takes whatever is left.
 */
export function returnShare(line: { qty: number; lineTotal: number }, alreadyQty: number, alreadyAmount: number, qty: number): number {
  if (alreadyQty + qty >= line.qty) return line.lineTotal - alreadyAmount;
  return Number((BigInt(line.lineTotal) * BigInt(qty) * 2n + BigInt(line.qty)) / (BigInt(line.qty) * 2n));
}

/** A period for reports: both days inclusive, in the store's calendar; at most about a year. */
export const reportRangeQuery = z
  .object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), categoryId: id.optional() })
  .refine((v) => v.from <= v.to, { message: "invalid_range", path: ["to"] })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 400, { message: "range_too_long", path: ["from"] });
export type ReportRangeQuery = z.infer<typeof reportRangeQuery>;

/** A price list: its own price for a pack when it has one, else retail less `discountBp`. */
export const priceListInput = z.object({
  nameAr: text(60),
  nameEn: text(60),
  discountBp: bp.default(0),
  sortOrder: z.number().int().min(0).max(1000).default(10),
  active: z.boolean().default(true),
});
export type PriceListInput = z.infer<typeof priceListInput>;

/** A pack's own price on a list (base minor units); null clears it, back to the list's rule. */
export const listPriceInput = z.object({ packId: z.string().min(1).max(64), amount: z.number().int().min(0).max(2_000_000_000).nullable() });
export type ListPriceInput = z.infer<typeof listPriceInput>;

/** What a pack costs on a list: its own price, else retail less the list's discount (to the minor unit). */
export function listPrice(retail: number | null | undefined, own: number | null | undefined, discountBp: number): number | null {
  if (own != null) return own;
  if (retail == null) return null;
  return Math.round((retail * (10_000 - discountBp)) / 10_000);
}
