import { z } from "zod";
import { amountFilter, currencyCode, id, optionalText, pageNumber, text } from "./common.js";

/** Barcodes and internal codes: letters, digits, dash, dot, underscore. Scanners send nothing else. */
export const barcode = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(/^[0-9A-Za-z._-]+$/, "invalid_barcode");

/** Money in base minor units (USD cents), up to $10,000,000. */
export const amountMinor = z.number().int().min(0).max(1_000_000_000);

export const categoryInput = z.object({
  nameAr: text(60),
  nameEn: text(60),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
  /** null = top level */
  parentId: id.nullable().default(null),
});
export type CategoryInput = z.infer<typeof categoryInput>;

/** A brand or a unit. */
export const lookupInput = z.object({ nameAr: text(60), nameEn: text(60), active: z.boolean().default(true) });
export type LookupInput = z.infer<typeof lookupInput>;

export const attributeInput = z.object({
  nameAr: text(60),
  nameEn: text(60),
  active: z.boolean().default(true),
  values: z.array(z.object({ id: id.optional(), nameAr: text(60), nameEn: text(60) })).min(1).max(100),
});
export type AttributeInput = z.infer<typeof attributeInput>;

export const packInput = z.object({
  id: id.optional(),
  kind: z.enum(["UNIT", "CARTON", "OTHER"]),
  nameAr: text(40),
  nameEn: text(40),
  qtyBase: z.number().int().min(1).max(100_000),
  active: z.boolean().default(true),
  barcodes: z.array(barcode).max(20).default([]),
  /** retail price of this pack in base minor units; null = not for sale on its own yet */
  price: amountMinor.nullable(),
  /** wholesale price of this pack; null = sells at the retail price on wholesale */
  wholesalePrice: amountMinor.nullable().default(null),
});
export type PackInput = z.infer<typeof packInput>;

const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((u) => u === "" || /^https:\/\/[^\s"'<>]+$/.test(u) || /^\/[^\s"'<>]*$/.test(u), "invalid_url")
  .transform((u) => (u === "" ? null : u))
  .nullable();

export const itemInput = z
  .object({
    /** empty → the server assigns one */
    code: z.union([barcode, z.literal("")]).default(""),
    nameAr: text(120),
    nameEn: text(120),
    sizeAr: optionalText(30),
    sizeEn: optionalText(30),
    variantAr: optionalText(60),
    variantEn: optionalText(60),
    categoryId: id.nullable(),
    brandId: id.nullable().default(null),
    unitId: id.nullable().default(null),
    attributeValueIds: z.array(id).max(30).default([]),
    imageUrl: imageUrl.default(null),
    active: z.boolean().default(true),
    trackStock: z.boolean().default(true),
    lowStockLevel: z.number().int().min(0).max(1_000_000).nullable().default(null),
    /** cost of ONE base unit, in milli-units of the base minor unit; null = leave unchanged */
    costMilli: z.number().int().min(0).max(1_000_000_000_000).nullable().default(null),
    packs: z.array(packInput).min(1).max(10),
  })
  .superRefine((v, ctx) => {
    if (v.packs.filter((p) => p.qtyBase === 1).length !== 1)
      ctx.addIssue({ code: "custom", path: ["packs"], message: "exactly_one_single" });
    if (new Set(v.packs.map((p) => p.qtyBase)).size !== v.packs.length)
      ctx.addIssue({ code: "custom", path: ["packs"], message: "duplicate_pack_size" });
    const codes = v.packs.flatMap((p) => p.barcodes);
    if (new Set(codes).size !== codes.length) ctx.addIssue({ code: "custom", path: ["packs"], message: "duplicate_barcode" });
  });
export type ItemInput = z.input<typeof itemInput>;
export type ItemInputParsed = z.output<typeof itemInput>;

export const itemQuery = z.object({
  q: z.string().trim().max(100).optional(),
  categoryId: id.optional(),
  brandId: id.optional(),
  unitId: id.optional(),
  active: z.enum(["true", "false", "all"]).default("true"),
  photo: z.enum(["yes", "no"]).optional(),
  priceMin: amountFilter,
  priceMax: amountFilter,
  page: pageNumber.optional(),
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type ItemQuery = z.infer<typeof itemQuery>;

export const rateInput = z.object({
  currencyCode,
  perBaseMajor: z.number().int().min(1).max(1_000_000_000),
  note: optionalText(200),
});
export type RateInput = z.infer<typeof rateInput>;

/**
 * One carton size for several items at once (e.g. every scent of a dish gel comes 24 to a box).
 * An item that already has a pack of this size gets it switched on, renamed and, if given, repriced.
 */
export const cartonsInput = z.object({
  itemIds: z.array(id).min(1).max(200),
  nameAr: text(40),
  nameEn: text(40),
  qtyBase: z.number().int().min(2).max(100_000),
  /** retail price of one carton in base minor units; null = leave prices as they are */
  price: amountMinor.nullable(),
  /** wholesale price of one carton; null = leave as it is */
  wholesalePrice: amountMinor.nullable().default(null),
});
export type CartonsInput = z.infer<typeof cartonsInput>;
