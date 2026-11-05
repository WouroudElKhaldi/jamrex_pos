import { z } from "zod";
import { currencyCode, id, optionalText, text } from "./common.js";

/**
 * Banknotes a cashier counts, per currency, in minor units (largest first). Used by the drawer
 * count screen; any currency without a list is counted as one total.
 */
export const DENOMINATIONS: Readonly<Record<string, readonly number[]>> = {
  USD: [10_000, 5_000, 2_000, 1_000, 500, 100],
  LBP: [100_000, 50_000, 20_000, 10_000, 5_000, 1_000],
  EUR: [50_000, 20_000, 10_000, 5_000, 2_000, 1_000, 500],
};

/** Cash amounts in a currency's minor units; up to 10^13 (fits LBP comfortably, exact in a double). */
export const cashAmount = z.number().int().min(0).max(10_000_000_000_000);
const positiveCash = cashAmount.refine((n) => n > 0, "zero_amount");

export const drawerCountInput = z
  .object({
    currency: currencyCode,
    counted: cashAmount,
    /** banknote value (minor units, as text) → how many */
    denominations: z.record(z.string().regex(/^\d{1,13}$/), z.number().int().min(0).max(100_000)).optional(),
  })
  .refine((c) => !c.denominations || Object.entries(c.denominations).reduce((s, [v, n]) => s + Number(v) * n, 0) === c.counted, {
    message: "denominations_mismatch",
    path: ["denominations"],
  });
export type DrawerCountInput = z.infer<typeof drawerCountInput>;

const counts = z
  .array(drawerCountInput)
  .min(1)
  .max(10)
  .refine((cs) => new Set(cs.map((c) => c.currency)).size === cs.length, "duplicate_currency");

export const openShiftInput = z.object({ cashPlaceId: id, counts });
export type OpenShiftInput = z.infer<typeof openShiftInput>;

export const closeShiftInput = z.object({ counts });
export type CloseShiftInput = z.infer<typeof closeShiftInput>;

/** A calendar day, "2026-11-05". */
export const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "invalid_date");

export const expenseInput = z.object({
  categoryId: id,
  currency: currencyCode,
  amount: positiveCash,
  /** where the money came from; omitted = the drawer of my open shift */
  cashPlaceId: id.optional(),
  /** who was paid: landlord, supplier, employee… */
  payee: optionalText(120),
  /** the day it was paid (bank, wallet or owner payments may be recorded later); default today */
  paidOn: isoDay.optional(),
  note: optionalText(300),
});
export type ExpenseInput = z.infer<typeof expenseInput>;

export const reviewInput = z.object({ decision: z.enum(["APPROVED", "REJECTED", "QUESTION"]), note: optionalText(300) });
export type ReviewInput = z.infer<typeof reviewInput>;

export const cashTransferInput = z
  .object({ fromPlaceId: id, toPlaceId: id, currency: currencyCode, amount: positiveCash, note: optionalText(300) })
  .refine((v) => v.fromPlaceId !== v.toPlaceId, { message: "same_location", path: ["toPlaceId"] });
export type CashTransferInput = z.infer<typeof cashTransferInput>;

export const otherIncomeInput = z.object({ currency: currencyCode, amount: positiveCash, note: text(300) });
export type OtherIncomeInput = z.infer<typeof otherIncomeInput>;

export const expenseCategoryInput = z.object({
  nameAr: text(60),
  nameEn: text(60),
  kind: z.enum(["EXPENSE", "GOODS"]).default("EXPENSE"),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
});
export type ExpenseCategoryInput = z.infer<typeof expenseCategoryInput>;

/** What a shift's money did, per currency, from the cash ledger. */
export interface ShiftCurrencySummary {
  /** counted when the shift opened */
  opening: number;
  sales: number;
  change: number;
  refunds: number;
  expenses: number;
  otherIncome: number;
  transfersIn: number;
  transfersOut: number;
  countDiff: number;
  /** what should be in the drawer now (hidden from the cashier during a blind close) */
  expected: number;
}

/** expected = opening + every movement since. Pure, so the screen and the server agree. */
export function shiftExpected(s: Omit<ShiftCurrencySummary, "expected">): number {
  return s.opening + s.sales + s.change + s.refunds + s.expenses + s.otherIncome + s.transfersIn + s.transfersOut + s.countDiff;
}

export const expenseQuery = z.object({
  from: isoDay.optional(),
  to: isoDay.optional(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "QUESTION"]).optional(),
  categoryId: id.optional(),
  cashPlaceId: id.optional(),
  kind: z.enum(["EXPENSE", "GOODS"]).optional(),
});
export type ExpenseQuery = z.infer<typeof expenseQuery>;

export const reportPeriod = z.object({ from: isoDay, to: isoDay });
export type ReportPeriod = z.infer<typeof reportPeriod>;

/** Places that hold physical cash and are counted; the others are payment sources only. */
export const COUNTED_PLACES = ["DRAWER", "SAFE"] as const;
