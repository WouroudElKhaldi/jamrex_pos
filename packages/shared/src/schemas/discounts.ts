import { z } from "zod";
import { dayFilter, text } from "./common.js";

/**
 * Automatic discounts (promotions): "10% off cleaning products", "5% off this item when you take
 * 12 or more". The till applies the best one to each line by itself; the cashier's own discount
 * only counts against their limit for what it adds on top.
 */
export const DISCOUNT_SCOPES = ["all", "category", "item"] as const;
export type DiscountScope = (typeof DISCOUNT_SCOPES)[number];

export const discountInput = z
  .object({
    nameAr: text(80),
    nameEn: text(80),
    discountBp: z.number().int().min(1).max(10_000),
    scope: z.enum(DISCOUNT_SCOPES),
    /** the category or item, for those scopes */
    targetId: z.string().min(1).max(64).nullable().default(null),
    /** the line must hold at least this many pieces (base units) */
    minQtyBase: z.number().int().min(1).max(100_000).default(1),
    /** first and last day, YYYY-MM-DD in the shop's time zone; open-ended when left out */
    startsOn: dayFilter,
    endsOn: dayFilter,
    /** only on retail prices (wholesale and other lists have their own) */
    retailOnly: z.boolean().default(true),
    active: z.boolean().default(true),
  })
  .refine((d) => d.scope === "all" || !!d.targetId, { message: "pick_target", path: ["targetId"] })
  .refine((d) => !d.startsOn || !d.endsOn || d.startsOn <= d.endsOn, { message: "ends_before_start", path: ["endsOn"] });
export type DiscountInput = z.infer<typeof discountInput>;

/** What a discount needs to be applied: the active ones, as the till and the server see them. */
export interface DiscountRule {
  id: string;
  nameAr: string;
  nameEn: string;
  discountBp: number;
  scope: DiscountScope;
  targetId: string | null;
  minQtyBase: number;
  retailOnly: boolean;
}

export interface DiscountLineIn {
  itemId: string;
  /** the item's category and that category's parent: a discount on the parent covers its sub-categories */
  categoryIds: (string | null)[];
  qty: number;
  qtyBase: number;
}

/** The best automatic discount for a line on a price list, or null. Ties go to the first rule. */
export function bestDiscount(line: DiscountLineIn, rules: readonly DiscountRule[], priceListId: string): DiscountRule | null {
  let best: DiscountRule | null = null;
  for (const r of rules) {
    if (r.retailOnly && priceListId !== "retail") continue;
    if (line.qty * line.qtyBase < r.minQtyBase) continue;
    if (r.scope === "item" && r.targetId !== line.itemId) continue;
    if (r.scope === "category" && !line.categoryIds.includes(r.targetId)) continue;
    if (!best || r.discountBp > best.discountBp) best = r;
  }
  return best;
}

/**
 * The part of a cart's discount the cashier added on top of the automatic ones, in basis points of
 * the total after automatic discounts (rounded up): what their discount limit is checked against.
 */
export function manualDiscountBp(withAll: { discount: number }, autoOnly: { discount: number; total: number }): number {
  const extra = withAll.discount - autoOnly.discount;
  if (extra <= 0 || autoOnly.total <= 0) return 0;
  return Number((BigInt(extra) * 10_000n + BigInt(autoOnly.total) - 1n) / BigInt(autoOnly.total));
}

/** What the till needs: the running discounts, and each sub-category's parent. */
export interface RunningDiscountsDto {
  rules: DiscountRule[];
  parents: Record<string, string>;
}

export type DiscountStatus = "running" | "scheduled" | "ended" | "off";
export interface DiscountDto extends DiscountRule {
  startsOn: string | null;
  endsOn: string | null;
  active: boolean;
  status: DiscountStatus;
  /** the category's or item's name, for those scopes */
  targetAr: string;
  targetEn: string;
  actorName: string;
  updatedAt: string;
  /** sale lines it was applied to, and what it took off (base minor units) */
  usedLines: number;
  givenAway: number;
}
