import { z } from "zod";
import { amountFilter, dayFilter, id, optionalText, pagedQuery, textFilter } from "./common.js";
import { priceListKey, saleLineInput } from "./sale.js";

const bp = z.number().int().min(0).max(10_000);

/** A priced offer from the till's cart. Prices are read on the server and frozen on the quote. */
export const quoteInput = z.object({
  lines: z.array(saleLineInput).min(1).max(300),
  discountBp: bp.default(0),
  priceList: priceListKey,
  customerId: id.optional(),
  customerName: optionalText(100),
  /** how many days the prices hold */
  validDays: z.number().int().min(1).max(365).default(15),
  note: optionalText(300),
});
export type QuoteInput = z.infer<typeof quoteInput>;

export const quotesQuery = z.object({
  ...pagedQuery,
  from: dayFilter,
  to: dayFilter,
  number: z.coerce.number().int().min(1).optional(),
  customer: textFilter,
  actor: textFilter,
  /** expired = still open but past its date */
  status: z.enum(["open", "expired", "accepted", "cancelled"]).optional(),
  totalMin: amountFilter,
  totalMax: amountFilter,
});
export type QuotesQuery = z.infer<typeof quotesQuery>;

/** The customer as printed on the invoice. Taken from the customer on file when the sale has one. */
export const invoiceInput = z.object({
  saleId: id,
  customerName: optionalText(100),
  customerAddress: optionalText(200),
  customerPhone: optionalText(30),
  customerTaxNumber: optionalText(40),
  note: optionalText(300),
});
export type InvoiceInput = z.infer<typeof invoiceInput>;

export const invoicesQuery = z.object({
  ...pagedQuery,
  from: dayFilter,
  to: dayFilter,
  number: z.coerce.number().int().min(1).optional(),
  saleNumber: z.coerce.number().int().min(1).optional(),
  customer: textFilter,
  actor: textFilter,
  totalMin: amountFilter,
  totalMax: amountFilter,
});
export type InvoicesQuery = z.infer<typeof invoicesQuery>;
