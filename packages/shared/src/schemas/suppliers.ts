import { z } from "zod";
import { amountFilter, optionalText, pagedQuery, text, textFilter } from "./common.js";

/** Base minor units. Well inside what an Int column holds ($20,000,000.00). */
const baseAmount = z.number().int().min(0).max(2_000_000_000);
const positiveBase = baseAmount.refine((n) => n > 0, "zero_amount");

export const supplierInput = z.object({
  name: text(100),
  contact: optionalText(100),
  phone: optionalText(30),
  address: optionalText(200),
  taxNumber: optionalText(40),
  notes: optionalText(300),
  email: optionalText(120),
  /** days they give us to pay; 0 = on delivery */
  paymentTermsDays: z.number().int().min(0).max(365).default(0),
  active: z.boolean().default(true),
});
export type SupplierInput = z.infer<typeof supplierInput>;

export const suppliersQuery = z.object({
  ...pagedQuery,
  q: z.string().trim().max(100).optional(),
  address: textFilter,
  active: z.enum(["yes", "no"]).optional(),
  /** only suppliers we owe something to */
  owing: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  balanceMin: amountFilter,
  balanceMax: amountFilter,
});
export type SuppliersQuery = z.infer<typeof suppliersQuery>;

/** What we already owed them before this system: once, while their account is empty. */
export const supplierOpeningInput = z.object({ amount: positiveBase, note: optionalText(200) });
export type SupplierOpeningInput = z.infer<typeof supplierOpeningInput>;

/** A correction or a credit note: + we owe more, − we owe less. Always with a reason. */
export const supplierAdjustInput = z.object({
  amount: z
    .number()
    .int()
    .min(-2_000_000_000)
    .max(2_000_000_000)
    .refine((n) => n !== 0, "zero_amount"),
  reason: text(200),
});
export type SupplierAdjustInput = z.infer<typeof supplierAdjustInput>;
