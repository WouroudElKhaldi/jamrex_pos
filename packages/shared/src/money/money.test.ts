import { test } from "node:test";
import assert from "node:assert/strict";
import { Fraction } from "./fraction.js";
import { asBase, formatAmount, fromBase, parseAmount, roundToStep, toBase, type PricedCurrency } from "./money.js";
import { changePlans, paymentState } from "./payment.js";

const USD = asBase({ code: "USD", minorUnits: 2, roundingStep: 1 });
const LBP: PricedCurrency = { code: "LBP", minorUnits: 0, roundingStep: 5000, perBaseMajor: 89_500 };
const CURRENCIES = [USD, LBP];

// ── Fraction ──
test("fractions are exact and normalised", () => {
  const third = Fraction.of(1, 3);
  assert.equal(third.add(third).add(third).cmp(Fraction.of(1)), 0);
  assert.deepEqual([Fraction.of(2, -4).num, Fraction.of(2, -4).den], [-1n, 2n]);
});

test("floor, ceil and round (half away from zero)", () => {
  assert.equal(Fraction.of(7, 2).floor(), 3n);
  assert.equal(Fraction.of(-7, 2).floor(), -4n);
  assert.equal(Fraction.of(7, 2).ceil(), 4n);
  assert.equal(Fraction.of(7, 2).round(), 4n);
  assert.equal(Fraction.of(-7, 2).round(), -4n);
  assert.equal(Fraction.of(5, 4).round(), 1n);
});

// ── parse / format ──
test("parses typed amounts exactly", () => {
  assert.equal(parseAmount("12.5", 2), 1250);
  assert.equal(parseAmount("1,300,000", 0), 1_300_000);
  assert.equal(parseAmount("٨٩٥٠٠", 0), 89_500);
  assert.equal(parseAmount("١٢٫٥٠", 2), 1250); // Arabic decimal separator
  assert.equal(parseAmount("0.1", 2), 10); // no 0.1 float drift
  assert.equal(parseAmount("12.345", 2), null); // too many decimals for USD
  assert.equal(parseAmount("12.5", 0), null);
  assert.equal(parseAmount("-5", 2), null);
  assert.equal(parseAmount("abc", 2), null);
  assert.equal(parseAmount("", 2), null);
});

test("formats amounts", () => {
  assert.equal(formatAmount(1250, 2), "12.50");
  assert.equal(formatAmount(5, 2), "0.05");
  assert.equal(formatAmount(1_300_000, 0), "1,300,000");
  assert.equal(formatAmount(-1250, 2), "-12.50");
  assert.equal(formatAmount(123456789, 2, { grouping: false }), "1234567.89");
});

// ── conversion & rounding ──
test("converts between USD and LBP exactly", () => {
  // $14.50 at 89,500 = 1,297,750 LBP
  assert.equal(fromBase(1450, LBP, 2).cmp(Fraction.of(1_297_750)), 0);
  // 89,500 LBP = 100 cents
  assert.equal(toBase(89_500, LBP, 2).cmp(Fraction.of(100)), 0);
  // 1,000 LBP = 1.117... cents, kept exact
  assert.equal(toBase(1000, LBP, 2).cmp(Fraction.of(100_000, 89_500)), 0);
});

test("rounds to the cash step", () => {
  assert.equal(roundToStep(1_297_750, 5000), 1_300_000);
  assert.equal(roundToStep(1_297_499, 5000, "down"), 1_295_000);
  assert.equal(roundToStep(1_295_001, 5000, "up"), 1_300_000);
  assert.equal(roundToStep(2500, 5000), 5000); // half rounds away from zero
});

// ── payment ──
test("exact USD payment: nothing owed, no change", () => {
  const s = paymentState({ totalBase: 1450, baseMinorUnits: 2, currencies: CURRENCIES, tendered: { USD: 1450 } });
  assert.ok(s.balanceBase.isZero());
  assert.deepEqual(s.dueIn, { USD: 0, LBP: 0 });
});

test("mixed payment: $10 + 400,000 LBP for a $14.50 sale", () => {
  const s = paymentState({ totalBase: 1450, baseMinorUnits: 2, currencies: CURRENCIES, tendered: { USD: 1000, LBP: 400_000 } });
  // 400,000 LBP = 446.9273... cents, so 3.0726... cents still owed
  assert.ok(s.balanceBase.isPositive());
  assert.equal(s.dueIn.USD, 4); // 4 cents, rounded up
  assert.equal(s.dueIn.LBP, 5000); // 2,750 LBP owed → one 5,000 note
});

test("change in one currency and mixed", () => {
  // $20 for a $14.50 sale → $5.50 change
  const s = paymentState({ totalBase: 1450, baseMinorUnits: 2, currencies: CURRENCIES, tendered: { USD: 2000 } });
  assert.equal(s.changeBase.cmp(Fraction.of(550)), 0);
  const plans = changePlans(s.changeBase, CURRENCIES, "USD", 2);
  const usd = plans.find((p) => p.kind === "USD")!;
  const lbp = plans.find((p) => p.kind === "LBP")!;
  const mixed = plans.find((p) => p.kind === "mixed")!;
  assert.deepEqual(usd.give, { USD: 550 });
  assert.ok(usd.roundingBase.isZero());
  // 5.50 × 89,500 = 492,250 → 490,000 (nearest 5,000); the shop keeps 2,250 LBP of value
  assert.deepEqual(lbp.give, { LBP: 490_000 });
  assert.ok(lbp.roundingBase.isPositive());
  // whole dollars only? step is 1 cent here, so the mixed plan is not needed
  assert.equal(mixed, undefined);
});

test("mixed change when dollar coins don't circulate (USD step = $1)", () => {
  const usdNotes = { ...USD, roundingStep: 100 };
  const currencies = [usdNotes, LBP];
  const s = paymentState({ totalBase: 1450, baseMinorUnits: 2, currencies, tendered: { USD: 2000 } });
  const mixed = changePlans(s.changeBase, currencies, "USD", 2).find((p) => p.kind === "mixed")!;
  // $5 in notes, then $0.50 = 44,750 LBP → 45,000 LBP; the shop gives away 250 LBP of value
  assert.deepEqual(mixed.give, { USD: 500, LBP: 45_000 });
  assert.ok(mixed.roundingBase.isNegative());
  // and every plan accounts for exactly the change owed
  for (const p of changePlans(s.changeBase, currencies, "USD", 2)) {
    let given = Fraction.ZERO;
    for (const c of currencies) given = given.add(toBase(p.give[c.code] ?? 0, c, 2));
    assert.equal(given.add(p.roundingBase).cmp(s.changeBase), 0, p.kind);
  }
});

test("rejects negative or fractional tendered amounts", () => {
  assert.throws(() => paymentState({ totalBase: 100, baseMinorUnits: 2, currencies: CURRENCIES, tendered: { USD: -1 } }));
  assert.throws(() => paymentState({ totalBase: 100, baseMinorUnits: 2, currencies: CURRENCIES, tendered: { LBP: 0.5 } }));
});
