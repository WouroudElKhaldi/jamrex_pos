import { z } from "zod";
import { cashAmount } from "./cash.js";
import { amountFilter, currencyCode, optionalText, pageNumber, text, textFilter } from "./common.js";

/** Base minor units. Well inside what an Int column holds ($20,000,000.00). */
const baseAmount = z.number().int().min(0).max(2_000_000_000);
const positiveBase = baseAmount.refine((n) => n > 0, "zero_amount");

export const customerInput = z.object({
  name: text(100),
  phone: optionalText(30),
  address: optionalText(200),
  taxNumber: optionalText(40),
  notes: optionalText(300),
  /** the most this customer may owe; 0 means cash only. Changing it needs customers.credit_limit. */
  creditLimit: baseAmount.default(0),
  /** the price list they buy at; null = retail */
  priceListId: z.string().min(1).max(64).nullable().default(null),
  active: z.boolean().default(true),
});
export type CustomerInput = z.infer<typeof customerInput>;

export const customersQuery = z.object({
  q: z.string().trim().max(100).optional(),
  /** only customers who owe something */
  owing: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  address: textFilter,
  active: z.enum(["yes", "no"]).optional(),
  balanceMin: amountFilter,
  balanceMax: amountFilter,
  page: pageNumber.optional(),
  cursor: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type CustomersQuery = z.infer<typeof customersQuery>;

/** Taking a payment on account: `amount` comes off the debt; `tendered` is the cash handed over. */
export const debtPaymentInput = z
  .object({
    clientRef: z.string().uuid(),
    amount: positiveBase,
    tendered: z.record(currencyCode, cashAmount),
    changeKind: z.string().max(10).optional(),
    note: optionalText(200),
  })
  .refine((p) => Object.values(p.tendered).some((n) => n > 0), { message: "nothing_tendered", path: ["tendered"] });
export type DebtPaymentInput = z.infer<typeof debtPaymentInput>;

/** What a customer already owed before this system: once, while their account is empty. */
export const openingDebtInput = z.object({ amount: positiveBase, note: optionalText(200) });
export type OpeningDebtInput = z.infer<typeof openingDebtInput>;

export const writeOffInput = z.object({ amount: positiveBase, reason: text(200) });
export type WriteOffInput = z.infer<typeof writeOffInput>;

export const pushSubscribeInput = z.object({
  endpoint: z.string().url().max(800),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  locale: z.enum(["ar", "en"]).default("ar"),
});
export type PushSubscribeInput = z.infer<typeof pushSubscribeInput>;

export const pushUnsubscribeInput = z.object({ endpoint: z.string().url().max(800) });
export type PushUnsubscribeInput = z.infer<typeof pushUnsubscribeInput>;
