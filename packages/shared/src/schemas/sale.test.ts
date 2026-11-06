import { test } from "node:test";
import assert from "node:assert/strict";
import { returnShare } from "./sale.js";

test("returning a line in parts adds up to exactly what was paid", () => {
  const line = { qty: 3, lineTotal: 1000 }; // 3 packs for $10.00 after a discount: $3.333…
  const a = returnShare(line, 0, 0, 1);
  const b = returnShare(line, 1, a, 1);
  const c = returnShare(line, 2, a + b, 1);
  assert.deepEqual([a, b, c], [333, 333, 334]);
  assert.equal(a + b + c, 1000);
});

test("returning everything at once gives back the whole line", () => {
  assert.equal(returnShare({ qty: 4, lineTotal: 900 }, 0, 0, 4), 900);
});
