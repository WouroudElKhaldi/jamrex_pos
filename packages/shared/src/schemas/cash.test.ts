import { test } from "node:test";
import assert from "node:assert/strict";
import { cashTransferInput, closeShiftInput, drawerCountInput, shiftExpected } from "./cash.js";

test("a banknote breakdown must add up to the counted total", () => {
  const ok = drawerCountInput.safeParse({ currency: "LBP", counted: 305_000, denominations: { "100000": 3, "5000": 1 } });
  assert.equal(ok.success, true);
  const bad = drawerCountInput.safeParse({ currency: "LBP", counted: 300_000, denominations: { "100000": 3, "5000": 1 } });
  assert.equal(bad.success, false);
});

test("each currency is counted once", () => {
  const r = closeShiftInput.safeParse({ counts: [{ currency: "USD", counted: 0 }, { currency: "USD", counted: 100 }] });
  assert.equal(r.success, false);
});

test("cash can't be transferred to the same place or as zero", () => {
  assert.equal(cashTransferInput.safeParse({ fromPlaceId: "a", toPlaceId: "a", currency: "USD", amount: 100 }).success, false);
  assert.equal(cashTransferInput.safeParse({ fromPlaceId: "a", toPlaceId: "b", currency: "USD", amount: 0 }).success, false);
});

test("expected cash in a drawer", () => {
  // opened with 500,000; sold 2,000,000; gave 15,000 change; paid 400,000 generator; sent 1,500,000 to the safe
  const expected = shiftExpected({ opening: 500_000, sales: 2_000_000, change: -15_000, refunds: 0, expenses: -400_000, otherIncome: 0, debtPayments: 0, transfersIn: 0, transfersOut: -1_500_000, countDiff: 0 });
  assert.equal(expected, 585_000);
});

test("debts collected into a drawer count towards what should be in it", () => {
  const empty = { opening: 0, sales: 0, change: 0, refunds: 0, expenses: 0, otherIncome: 0, transfersIn: 0, transfersOut: 0, countDiff: 0 };
  assert.equal(shiftExpected({ ...empty, opening: 1000, debtPayments: 2500 }), 3500);
});
