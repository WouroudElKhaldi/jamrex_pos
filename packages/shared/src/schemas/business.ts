import { z } from "zod";
import { currencyCode, hexColor, locale, optionalText, password, text, username } from "./common.js";

export const branchInput = z.object({
  code: z.string().trim().toUpperCase().min(1).max(10).regex(/^[A-Z0-9-]+$/, "invalid_code"),
  nameAr: text(80),
  nameEn: text(80),
  addressAr: optionalText(200),
  addressEn: optionalText(200),
  phone: optionalText(30),
  active: z.boolean().default(true),
});
export type BranchInput = z.infer<typeof branchInput>;

export const currencyInput = z.object({
  code: currencyCode,
  nameAr: text(40),
  nameEn: text(40),
  symbol: text(8),
  minorUnits: z.number().int().min(0).max(3),
  roundingStep: z.number().int().min(1).max(1_000_000),
  active: z.boolean().default(true),
});
export type CurrencyInput = z.infer<typeof currencyInput>;

export const businessInput = z.object({
  nameAr: text(80),
  nameEn: text(80),
  brandColor: hexColor,
  defaultLocale: locale,
  digits: z.enum(["latn", "arab"]),
});
export type BusinessInput = z.infer<typeof businessInput>;

/** Shop-wide selling rules, set by the owner in Settings. */
export const salesRulesInput = z.object({
  /** sales reps may take back goods from their own sales, on the road */
  repReturns: z.boolean(),
  /** the most one such return can be worth, base minor units */
  repReturnLimit: z.number().int().min(0).max(100_000_000),
});
export type SalesRules = z.infer<typeof salesRulesInput>;
export const SALES_RULES_KEY = "sales.rules";
export const DEFAULT_SALES_RULES: SalesRules = { repReturns: false, repReturnLimit: 2000 };

/**
 * First-run setup: creates the business, its currencies, the first branch and the owner.
 * Only accepted while the installation has no business yet.
 */
export const setupInput = z.object({
  business: businessInput.omit({ brandColor: true }).extend({ brandColor: hexColor.default("#0f766e") }),
  baseCurrency: currencyCode,
  currencies: z.array(currencyInput).min(1).max(10),
  branch: branchInput,
  owner: z.object({ displayName: text(80), username, password }),
});
export type SetupInput = z.infer<typeof setupInput>;
