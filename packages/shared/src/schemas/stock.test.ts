import { test } from "node:test";
import assert from "node:assert/strict";
import { movingAverageCost, splitCartons, transferInput } from "./stock.js";

test("cartons and loose for display", () => {
  assert.deepEqual(splitCartons(47, 12), { cartons: 3, loose: 11 });
  assert.deepEqual(splitCartons(12, 12), { cartons: 1, loose: 0 });
  assert.deepEqual(splitCartons(5, null), { cartons: 0, loose: 5 });
  assert.deepEqual(splitCartons(-14, 12), { cartons: -1, loose: -2 });
});

test("moving average cost", () => {
  // 10 units at $1.00 + 30 units at $1.40 → $1.30
  assert.equal(movingAverageCost(10, 100_000, 30, 140_000), 130_000);
  // nothing on hand: the new cost wins
  assert.equal(movingAverageCost(0, 100_000, 12, 150_000), 150_000);
  assert.equal(movingAverageCost(-3, 100_000, 12, 150_000), 150_000);
  // no previous cost
  assert.equal(movingAverageCost(5, null, 5, 90_000), 90_000);
  // rounding is half up and exact: (1×1 + 2×2)/3 = 1.666… → 2
  assert.equal(movingAverageCost(1, 1, 2, 2), 2);
});

test("a transfer must go somewhere else", () => {
  const r = transferInput.safeParse({ fromLocationId: "a1", toLocationId: "a1", itemId: "i1", form: "LOOSE", qtyBase: 1 });
  assert.equal(r.success, false);
});
