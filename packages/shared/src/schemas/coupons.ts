import { z } from "zod";
import { dayFilter, optionalText } from "./common.js";

/**
 * Coupons: a code the customer brings ("SUMMER10") that takes a % or a fixed amount off the whole
 * cart, after line and cart discounts. It may need a minimum total, run between two days and be
 * used a set number of times (cancelled sales give the use back).
 */
export const COUPON_KINDS = ["percent", "amount"] as const;
export type CouponKind = (typeof COUPON_KINDS)[number];

/** codes are kept upper-case: what's printed is what's typed */
export const couponCode = z
  .string()
  .trim()
  .min(3)
  .max(24)
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9-]+$/, "coupon_code_chars"));

export const couponInput = z
  .object({
    code: couponCode,
    note: optionalText(200),
    kind: z.enum(COUPON_KINDS),
    /** basis points for percent, base minor units for amount */
    value: z.number().int().min(1).max(2_000_000_000),
    /** the cart must come to at least this, before the coupon (base minor units) */
    minTotal: z.number().int().min(0).max(2_000_000_000).default(0),
    startsOn: dayFilter,
    endsOn: dayFilter,
    /** how many sales may use it; null = no limit */
    maxUses: z.number().int().min(1).max(1_000_000).nullable().default(null),
    active: z.boolean().default(true),
  })
  .refine((c) => c.kind !== "percent" || c.value <= 10_000, { message: "percent_over_100", path: ["value"] })
  .refine((c) => !c.startsOn || !c.endsOn || c.startsOn <= c.endsOn, { message: "ends_before_start", path: ["endsOn"] });
export type CouponInput = z.infer<typeof couponInput>;

/** What the till needs to apply a coupon. */
export interface CouponRule {
  id: string;
  code: string;
  kind: CouponKind;
  value: number;
  minTotal: number;
}

export type CouponStatus = "running" | "scheduled" | "ended" | "used_up" | "off";
export interface CouponDto extends CouponRule {
  note: string;
  startsOn: string | null;
  endsOn: string | null;
  maxUses: number | null;
  active: boolean;
  status: CouponStatus;
  /** sales that used it (not cancelled), and what it took off, base minor units */
  uses: number;
  givenAway: number;
  actorName: string;
  createdAt: string;
}
