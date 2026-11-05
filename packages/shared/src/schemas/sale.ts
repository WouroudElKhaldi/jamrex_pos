import { z } from "zod";
import { cashAmount } from "./cash.js";
import { currencyCode, id, optionalText, text } from "./common.js";

const bp = z.number().int().min(0).max(10_000);

export const saleLineInput = z.object({
  packId: id,
  qty: z.number().int().min(1).max(100_000),
  discountBp: bp.default(0),
});
export type SaleLineInput = z.infer<typeof saleLineInput>;

export const saleInput = z
  .object({
    /** random id from the till for this checkout; a retry with the same id returns the first sale */
    clientRef: z.string().uuid(),
    lines: z.array(saleLineInput).min(1).max(300),
    discountBp: bp.default(0),
    tendered: z.record(currencyCode, cashAmount),
    /** which change plan the cashier picked: a currency code or "mixed" */
    changeKind: z.string().max(10).optional(),
    /**
     * prices the till showed (base minor units); the server refuses the sale if its own total
     * differs, so a stale screen never charges a price nobody saw
     */
    expectedTotal: z.number().int().min(0),
  })
  .refine((s) => Object.values(s.tendered).some((n) => n > 0) || s.expectedTotal === 0, { message: "nothing_tendered", path: ["tendered"] });
export type SaleInput = z.infer<typeof saleInput>;

export const voidInput = z.object({ reason: text(200) });
export type VoidInput = z.infer<typeof voidInput>;

export const holdInput = z.object({
  label: optionalText(60),
  cart: z.array(saleLineInput).min(1).max(300),
  discountBp: bp.default(0),
});
export type HoldInput = z.infer<typeof holdInput>;

export const salesQuery = z.object({
  shiftId: id.optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  number: z.coerce.number().int().min(1).optional(),
});
export type SalesQuery = z.infer<typeof salesQuery>;
