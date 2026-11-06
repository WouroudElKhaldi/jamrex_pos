import { test } from "node:test";
import assert from "node:assert/strict";
import { bestDiscount, manualDiscountBp, priceCart, type DiscountRule } from "@pos/shared";

const rule = (r: Partial<DiscountRule>): DiscountRule => ({ id: "d", nameAr: "", nameEn: "", discountBp: 1000, scope: "all", targetId: null, minQtyBase: 1, retailOnly: true, ...r });

test("picks the biggest discount that fits the line", () => {
  const rules = [rule({ id: "all5", discountBp: 500 }), rule({ id: "cat10", scope: "category", targetId: "parent" }), rule({ id: "item20", scope: "item", targetId: "other", discountBp: 2000 })];
  // a discount on a parent category covers its sub-categories
  assert.equal(bestDiscount({ itemId: "i", categoryIds: ["child", "parent"], qty: 1, qtyBase: 1 }, rules, "retail")?.id, "cat10");
  assert.equal(bestDiscount({ itemId: "i", categoryIds: ["x", null], qty: 1, qtyBase: 1 }, rules, "retail")?.id, "all5");
});

test("minimum pieces count packs × pack size, and retail-only skips other lists", () => {
  const rules = [rule({ minQtyBase: 12 })];
  assert.equal(bestDiscount({ itemId: "i", categoryIds: [], qty: 11, qtyBase: 1 }, rules, "retail"), null);
  assert.equal(bestDiscount({ itemId: "i", categoryIds: [], qty: 1, qtyBase: 12 }, rules, "retail")?.id, "d");
  assert.equal(bestDiscount({ itemId: "i", categoryIds: [], qty: 1, qtyBase: 12 }, rules, "wholesale"), null);
  assert.equal(bestDiscount({ itemId: "i", categoryIds: [], qty: 1, qtyBase: 12 }, [rule({ minQtyBase: 12, retailOnly: false })], "wholesale")?.id, "d");
});

test("the cashier's limit only sees what they add on top of automatic discounts", () => {
  const lines = [{ unitPrice: 1000, qty: 1, discountBp: 1000 }];
  const auto = priceCart(lines, 0);
  assert.equal(manualDiscountBp(priceCart(lines, 0), auto), 0);
  // 5% more on a $9.00 total after the automatic 10%
  assert.equal(manualDiscountBp(priceCart(lines, 500), auto), 500);
});

test("a coupon comes off last, is shared over the lines and never goes below zero", () => {
  const lines = [{ unitPrice: 1000, qty: 1, discountBp: 0 }, { unitPrice: 3000, qty: 1, discountBp: 0 }];
  // 10% cart discount, then 10% coupon on the $36.00 left
  const c = priceCart(lines, 1000, { kind: "percent", value: 1000 });
  assert.equal(c.couponOff, 360);
  assert.equal(c.total, 3240);
  assert.equal(c.lines.reduce((s, l) => s + l.lineTotal, 0), c.total);
  // a $50 coupon on a $40 cart takes it to zero, not below
  const big = priceCart(lines, 0, { kind: "amount", value: 5000 });
  assert.equal(big.total, 0);
  assert.equal(big.couponOff, 4000);
});
