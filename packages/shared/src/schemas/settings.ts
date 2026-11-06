import { z } from "zod";
import { hexColor, optionalText } from "./common.js";

/** What every printed document says, set once by the owner. */
export const receiptSettingsInput = z.object({
  /** extra lines under the shop's name */
  headerAr: optionalText(200),
  headerEn: optionalText(200),
  /** replaces the thank-you line when filled in */
  footerAr: optionalText(200),
  footerEn: optionalText(200),
  paper: z.enum(["80", "58"]),
  showCashier: z.boolean(),
  /** the item's name in the other language, under the main one */
  showOtherLanguage: z.boolean(),
  showRate: z.boolean(),
});
export type ReceiptSettings = z.infer<typeof receiptSettingsInput>;

const prefix = z.string().trim().max(8).regex(/^[\p{L}\p{N}/_-]*$/u, "invalid_prefix");

/** Shown in front of a document's number. Numbers themselves stay gap-free and never change. */
export const prefixesInput = z.object({
  sale: prefix,
  return: prefix,
  quote: prefix,
  invoice: prefix,
  purchase: prefix,
  purchaseOrder: prefix,
  purchaseReturn: prefix,
  supplierPayment: prefix,
});
export type Prefixes = z.infer<typeof prefixesInput>;
export type DocumentKind = keyof Prefixes;

/** Tax is inside the shelf price: it is shown on documents, it never changes a total. */
export const taxSettingsInput = z.object({
  enabled: z.boolean(),
  nameAr: optionalText(40),
  nameEn: optionalText(40),
  /** basis points: 1100 = 11% */
  rateBp: z.number().int().min(0).max(10_000),
  /** the shop's tax registration number */
  taxNumber: optionalText(40),
});
export type TaxSettings = z.infer<typeof taxSettingsInput>;

export const PALETTES = ["shop", "teal", "ocean", "indigo", "violet", "rose", "sunset", "gold", "cedar", "graphite", "custom"] as const;
export type Palette = (typeof PALETTES)[number];

export const appearanceInput = z.object({
  theme: z.enum(["system", "light", "dark"]),
  textSize: z.enum(["normal", "large"]),
  compactMenu: z.boolean(),
  /** the colour scheme: "shop" follows the business's own colour, "custom" uses customColor */
  palette: z.enum(PALETTES).default("shop"),
  customColor: hexColor.default("#0f766e"),
});
export type Appearance = z.infer<typeof appearanceInput>;

export const marginQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
export type MarginQuery = z.infer<typeof marginQuery>;

export const RECEIPT_KEY = "documents.receipt";
export const PREFIXES_KEY = "documents.prefixes";
export const TAX_KEY = "documents.tax";

export const DEFAULT_RECEIPT: ReceiptSettings = { headerAr: "", headerEn: "", footerAr: "", footerEn: "", paper: "80", showCashier: true, showOtherLanguage: true, showRate: true };
export const DEFAULT_PREFIXES: Prefixes = { sale: "", return: "R-", quote: "Q-", invoice: "INV-", purchase: "P-", purchaseOrder: "PO-", purchaseReturn: "PR-", supplierPayment: "SP-" };
export const DEFAULT_TAX: TaxSettings = { enabled: false, nameAr: "ض.ق.م", nameEn: "VAT", rateBp: 1100, taxNumber: "" };
export const DEFAULT_APPEARANCE: Appearance = { theme: "system", textSize: "normal", compactMenu: false, palette: "shop", customColor: "#0f766e" };

/** The part of a tax-inclusive amount that is tax, rounded to the minor unit. */
export function includedTax(amount: number, rateBp: number): number {
  if (rateBp <= 0) return 0;
  return amount - Math.round((amount * 10_000) / (10_000 + rateBp));
}
