import { Fraction } from "./fraction.js";
import { fromBase, roundToStep, toBase, type PricedCurrency } from "./money.js";

/**
 * The payment screen's maths. Pure: the till shows it live, the server recomputes it from the
 * stored rates before saving, and both must agree to the unit.
 *
 * Vocabulary
 *  - total:     what the sale costs, in base minor units (cents)
 *  - tendered:  cash handed over, per currency, in that currency's minor units
 *  - change:    cash handed back, per currency
 *  - rounding:  value kept (+) or given away (−) because cash can't be split finer than a banknote;
 *               recorded on every sale so the drawer still balances
 */

export interface PaymentInput {
  totalBase: number;
  baseMinorUnits: number;
  /** every currency the till accepts, each with the rate frozen for this sale */
  currencies: readonly PricedCurrency[];
  tendered: Readonly<Record<string, number>>;
}

export interface PaymentState {
  /** exact value received, in base minor units */
  paidBase: Fraction;
  /** > 0: still owed. < 0: change is due. Exact. */
  balanceBase: Fraction;
  /** what's still owed in each currency, rounded UP to that currency's cash step (0 if paid) */
  dueIn: Record<string, number>;
  /** exact change value in base minor units (0 if none) */
  changeBase: Fraction;
}

export function paymentState(input: PaymentInput): PaymentState {
  let paid = Fraction.ZERO;
  for (const c of input.currencies) {
    const amount = input.tendered[c.code] ?? 0;
    if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError(`bad tendered amount for ${c.code}`);
    paid = paid.add(toBase(amount, c, input.baseMinorUnits));
  }
  const balance = Fraction.of(input.totalBase).sub(paid);
  const dueIn: Record<string, number> = {};
  for (const c of input.currencies) {
    dueIn[c.code] = balance.isPositive() ? roundToStep(fromBase(balance, c, input.baseMinorUnits), c.roundingStep, "up") : 0;
  }
  return { paidBase: paid, balanceBase: balance, dueIn, changeBase: balance.isNegative() ? balance.neg() : Fraction.ZERO };
}

export interface ChangePlan {
  /** label for the option: one currency's code, or "mixed" */
  kind: string;
  /** cash handed back, per currency, in minor units */
  give: Record<string, number>;
  /** value the shop keeps (+) or gives away (−) by rounding, in base minor units, exact */
  roundingBase: Fraction;
}

/**
 * Ways to hand back change, for the cashier to pick from (the drawer may lack one currency):
 *  - all in one currency, rounded to its cash step;
 *  - mixed: whole steps of the base currency first, the remainder in the other currency.
 * Each plan states its rounding so it can be recorded.
 */
export function changePlans(changeBase: Fraction, currencies: readonly PricedCurrency[], baseCode: string, baseMinorUnits: number): ChangePlan[] {
  if (!changeBase.isPositive()) return [];
  const plans: ChangePlan[] = [];
  const value = (give: Record<string, number>) => {
    let v = Fraction.ZERO;
    for (const c of currencies) v = v.add(toBase(give[c.code] ?? 0, c, baseMinorUnits));
    return v;
  };

  for (const c of currencies) {
    const amount = roundToStep(fromBase(changeBase, c, baseMinorUnits), c.roundingStep, "nearest");
    const give = { [c.code]: amount };
    plans.push({ kind: c.code, give, roundingBase: changeBase.sub(value(give)) });
  }

  const base = currencies.find((c) => c.code === baseCode);
  if (base) {
    for (const other of currencies) {
      if (other.code === baseCode) continue;
      const basePart = roundToStep(changeBase, base.roundingStep, "down");
      const rest = changeBase.sub(Fraction.of(basePart));
      if (basePart === 0 || rest.isZero()) continue; // not actually mixed
      const otherPart = roundToStep(fromBase(rest, other, baseMinorUnits), other.roundingStep, "nearest");
      const give = { [baseCode]: basePart, [other.code]: otherPart };
      plans.push({ kind: "mixed", give, roundingBase: changeBase.sub(value(give)) });
    }
  }
  return plans;
}
