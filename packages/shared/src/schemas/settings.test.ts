import assert from "node:assert/strict";
import { test } from "node:test";
import { includedTax, prefixesInput, DEFAULT_PREFIXES } from "./settings.js";

test("tax inside a price", () => {
  assert.equal(includedTax(11100, 1100), 1100); // $111.00 at 11% holds $11.00
  assert.equal(includedTax(11100, 0), 0);
  assert.equal(includedTax(0, 1100), 0);
  assert.equal(includedTax(215, 1100), 21); // $2.15 → 21 cents, rounded
});

test("prefixes take letters, digits and simple separators only", () => {
  assert.equal(prefixesInput.safeParse(DEFAULT_PREFIXES).success, true);
  assert.equal(prefixesInput.safeParse({ ...DEFAULT_PREFIXES, sale: "فا-" }).success, true);
  assert.equal(prefixesInput.safeParse({ ...DEFAULT_PREFIXES, sale: "<b>" }).success, false);
  assert.equal(prefixesInput.safeParse({ ...DEFAULT_PREFIXES, sale: "TOOLONGPREFIX" }).success, false);
});
