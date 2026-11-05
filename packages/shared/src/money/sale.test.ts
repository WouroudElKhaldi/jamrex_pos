import { test } from "node:test";
import assert from "node:assert/strict";
import { asBase, toBase, type PricedCurrency } from "./money.js";
import { applyBp, effectiveDiscountBp, priceCart, roundingToMilli, settle } from "./sale.js";
import { Fraction } from "./fraction.js";

const USD = asBase({ code: "USD", minorUnits: 2, roundingStep: 100 }); // whole-dollar notes
const LBP: PricedCurrency = { code: "LBP", minorUnits: 0, roundingStep: 5000, perBaseMajor: 89_500 };
const CUR = [USD, LBP];
const base = { baseCode: "USD", baseMinorUnits: 2, currencies: CUR };

test("percent of an amount, half up", () => {
  assert.equal(applyBp(1000, 500), 50);
  assert.equal(applyBp(225, 1000), 23); // 22.5 → 23
  assert.equal(applyBp(0, 9999), 0);
});

test("cart without discounts", () => {
  const c = priceCart([{ unitPrice: 225, qty: 2, discountBp: 0 }, { unitPrice: 1000, qty: 1, discountBp: 0 }], 0);
  assert.deepEqual([c.subtotal, c.discount, c.total], [1450, 0, 1450]);
  assert.deepEqual(c.lines.map((l) => l.lineTotal), [450, 1000]);
});

test("line and cart discounts; lines always sum to the total", () => {
  const c = priceCart(
    [
      { unitPrice: 333, qty: 3, discountBp: 0 },
      { unitPrice: 101, qty: 1, discountBp: 1000 },
      { unitPrice: 7, qty: 1, discountBp: 0 },
    ],
    500,
  );
  assert.equal(c.lines.reduce((s, l) => s + l.lineTotal, 0), c.total);
  assert.equal(c.total, c.subtotal - c.discount);
  assert.ok(c.lines.every((l) => l.lineTotal >= 0));
});

test("effective discount for limit checks rounds up (never under-reports)", () => {
  const c = priceCart([{ unitPrice: 300, qty: 1, discountBp: 0 }], 334); // 3.34% of $3.00 = 10.02c → 10c
  assert.ok(effectiveDiscountBp(c) >= 333);
});

test("pay exactly in USD", () => {
  const r = settle({ ...base, totalBase: 1450, tendered: { USD: 1450 } });
  assert.deepEqual(r, { ok: true, change: {}, roundingBase: Fraction.ZERO });
});

test("pay $20 for $14.50, change all in LBP", () => {
  const r = settle({ ...base, totalBase: 1450, tendered: { USD: 2000 }, changeKind: "LBP" });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.deepEqual(r.change, { LBP: 490_000 });
    // 5.50 × 89,500 = 492,250 → 490,000: the shop keeps 2,250 LBP of value
    assert.ok(r.roundingBase.isPositive());
  }
});

test("pay $20 for $14.50, mixed change: $5 + 45,000 LBP", () => {
  const r = settle({ ...base, totalBase: 1450, tendered: { USD: 2000 }, changeKind: "mixed" });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.change, { USD: 500, LBP: 45_000 });
});

test("a cash price rounded to the nearest note is accepted", () => {
  // $14.47 = 1,295,065 LBP; the nearest note amount is 1,295,000 (65 LBP short, under half of 5,000)
  const r = settle({ ...base, totalBase: 1447, tendered: { LBP: 1_295_000 } });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.roundingBase.isNegative());
});

test("really underpaid is refused", () => {
  // $14.50 = 1,297,750 LBP: 1,295,000 is 2,750 short, more than half a 5,000 note
  assert.equal(settle({ ...base, totalBase: 1450, tendered: { LBP: 1_295_000 } }).ok, false);
  assert.equal(settle({ ...base, totalBase: 1450, tendered: { LBP: 1_200_000 } }).ok, false);
  // 50¢ short in dollars: LBP can still pay it, so it isn't forgiven
  assert.equal(settle({ ...base, totalBase: 1450, tendered: { USD: 1400 } }).ok, false);
});

test("tendered − change ± rounding = total, exactly, for every plan", () => {
  for (const kind of ["USD", "LBP", "mixed"]) {
    const tendered = { USD: 5000, LBP: 100_000 };
    const r = settle({ ...base, totalBase: 3725, tendered, changeKind: kind });
    if (!r.ok) continue;
    let paid = Fraction.ZERO;
    for (const c of CUR) paid = paid.add(toBase(tendered[c.code as "USD" | "LBP"], c, 2)).sub(toBase(r.change[c.code] ?? 0, c, 2));
    assert.equal(paid.sub(r.roundingBase).cmp(Fraction.of(3725)), 0, kind);
  }
});

test("rounding stored in milli-cents", () => {
  assert.equal(roundingToMilli(Fraction.of(5, 2)), 2500);
  assert.equal(roundingToMilli(Fraction.of(-1, 3)), -333);
});
