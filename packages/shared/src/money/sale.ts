import { Fraction } from "./fraction.js";
import { toBase, type PricedCurrency } from "./money.js";
import { changePlans, paymentState, type ChangePlan } from "./payment.js";

/**
 * Pricing and settling a sale. Pure functions used twice: by the till to show the cart live, and
 * by the server to recompute everything from database prices before saving. Both must agree.
 */

export interface CartLineIn {
  /** price of one pack in base minor units */
  unitPrice: number;
  qty: number;
  /** line discount in basis points (1000 = 10%) */
  discountBp: number;
}

export interface PricedLine {
  gross: number;
  lineDiscount: number;
  /** after line AND share of cart discount; the lines always add up to the total exactly */
  lineTotal: number;
}

export interface PricedCart {
  lines: PricedLine[];
  subtotal: number;
  /** every discount, the coupon's included */
  discount: number;
  /** what the coupon took off (part of `discount`) */
  couponOff: number;
  total: number;
}

/** A coupon's value: a % (basis points) or a fixed amount (base minor units). */
export interface CouponOff {
  kind: "percent" | "amount";
  value: number;
}

/** What a coupon takes off a cart that comes to `net`: never more than the cart. */
export function couponAmount(c: CouponOff, net: number): number {
  return Math.max(0, c.kind === "percent" ? applyBp(net, Math.min(c.value, 10_000)) : Math.min(c.value, net));
}

/** amount × bp / 10000, rounded half up, exactly. */
export function applyBp(amount: number, bp: number): number {
  return Number((BigInt(amount) * BigInt(bp) * 2n + 10_000n) / 20_000n);
}

/** The coupon comes off last, after line and cart discounts, and is shared over the lines like the cart discount. */
export function priceCart(lines: readonly CartLineIn[], cartDiscountBp: number, coupon: CouponOff | null = null): PricedCart {
  const step1 = lines.map((l) => {
    const gross = l.unitPrice * l.qty;
    const lineDiscount = applyBp(gross, l.discountBp);
    return { gross, lineDiscount, net: gross - lineDiscount };
  });
  const sumNet = step1.reduce((s, l) => s + l.net, 0);
  const bpOff = applyBp(sumNet, cartDiscountBp);
  const couponOff = coupon ? couponAmount(coupon, sumNet - bpOff) : 0;
  const cartDiscount = bpOff + couponOff;

  // spread the cart discount over the lines in proportion to their net, largest remainder first,
  // so each line's total is exact and the lines sum to the sale total to the cent
  const shares = step1.map((l, i) => {
    const exact = sumNet === 0 ? 0n : BigInt(cartDiscount) * BigInt(l.net);
    const floor = sumNet === 0 ? 0 : Number(exact / BigInt(sumNet));
    const rem = sumNet === 0 ? 0n : exact % BigInt(sumNet);
    return { i, floor, rem };
  });
  let left = cartDiscount - shares.reduce((s, x) => s + x.floor, 0);
  for (const s of [...shares].sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.i - b.i))) {
    if (left <= 0) break;
    s.floor += 1;
    left -= 1;
  }

  const priced = step1.map((l, i) => ({ gross: l.gross, lineDiscount: l.lineDiscount, lineTotal: l.net - shares[i]!.floor }));
  const subtotal = step1.reduce((s, l) => s + l.gross, 0);
  const discount = step1.reduce((s, l) => s + l.lineDiscount, 0) + cartDiscount;
  return { lines: priced, subtotal, discount, couponOff, total: subtotal - discount };
}

/** The biggest discount on the sale, in basis points of the gross: what the cashier's limit is checked against. */
export function effectiveDiscountBp(cart: PricedCart): number {
  if (cart.subtotal === 0) return 0;
  return Number((BigInt(cart.discount) * 10_000n + BigInt(cart.subtotal) - 1n) / BigInt(cart.subtotal));
}

export type SettleResult =
  | { ok: true; change: Record<string, number>; roundingBase: Fraction }
  | { ok: false; reason: "underpaid"; dueBase: Fraction }
  | { ok: false; reason: "unknown_change_plan" };

/**
 * Is this payment enough, and what goes back? `changeKind` picks one of the change plans
 * (a currency code or "mixed"); without one, the first plan is used.
 *
 * Cash tolerance: banknotes can't split the smallest cash step (Jamrex: 5,000 LBP ≈ 5.6¢), so a
 * customer who is short by less than half of it has paid; the shop records the loss as rounding.
 */
export function settle(input: {
  totalBase: number;
  baseCode: string;
  baseMinorUnits: number;
  currencies: readonly PricedCurrency[];
  tendered: Readonly<Record<string, number>>;
  changeKind?: string;
}): SettleResult {
  const state = paymentState({ totalBase: input.totalBase, baseMinorUnits: input.baseMinorUnits, currencies: input.currencies, tendered: input.tendered });

  if (state.balanceBase.isPositive()) {
    // what's left must be smaller than half of the SMALLEST cash step on offer: if any currency
    // can still pay it (e.g. 50¢ in LBP when dollars only come in whole notes), it isn't forgiven
    const smallestStep = input.currencies
      .map((c) => toBase(c.roundingStep, c, input.baseMinorUnits))
      .reduce((min, v) => (v.cmp(min) < 0 ? v : min));
    if (state.balanceBase.mul(Fraction.of(2)).cmp(smallestStep) > 0) return { ok: false, reason: "underpaid", dueBase: state.balanceBase };
    return { ok: true, change: {}, roundingBase: state.balanceBase.neg() };
  }

  if (state.changeBase.isZero()) return { ok: true, change: {}, roundingBase: Fraction.ZERO };

  const plans: ChangePlan[] = changePlans(state.changeBase, input.currencies, input.baseCode, input.baseMinorUnits);
  const plan = input.changeKind ? plans.find((p) => p.kind === input.changeKind) : plans[0];
  if (!plan) return { ok: false, reason: "unknown_change_plan" };
  const change = Object.fromEntries(Object.entries(plan.give).filter(([, n]) => n > 0));
  return { ok: true, change, roundingBase: plan.roundingBase };
}

/** Rounding as stored on a sale: thousandths of a base minor unit, rounded half away from zero. */
export function roundingToMilli(roundingBase: Fraction): number {
  return Number(roundingBase.mul(Fraction.of(1000)).round());
}
