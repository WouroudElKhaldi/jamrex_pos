import { test } from "node:test";
import assert from "node:assert/strict";
import { CODE128_PATTERNS, code128Values, code128Widths } from "./code128.js";

test("every symbol is 11 modules wide, and all symbols differ", () => {
  assert.equal(CODE128_PATTERNS.length, 106);
  for (const p of CODE128_PATTERNS) assert.equal([...p].reduce((s, c) => s + Number(c), 0), 11, p);
  assert.equal(new Set(CODE128_PATTERNS).size, 106);
});

test("text uses set B with the weighted check symbol", () => {
  // "AB": start B 104, A=33, B=34 → (104 + 33·1 + 34·2) mod 103 = 205 mod 103 = 102
  assert.deepEqual(code128Values("AB"), [104, 33, 34, 102]);
});

test("all-digit codes use set C, two digits per symbol", () => {
  // start C 105, 12, 34 → (105 + 12 + 68) mod 103 = 82
  assert.deepEqual(code128Values("1234"), [105, 12, 34, 82]);
  const ean = "5285000123456";
  const v = code128Values(ean);
  assert.equal(v[0], 105);
  assert.equal(v.at(-3), 100, "switches to set B for the odd last digit");
  assert.equal(v.at(-2), "6".charCodeAt(0) - 32);
});

test("short digit codes stay in set B", () => {
  assert.equal(code128Values("123")[0], 104);
});

test("widths start with a bar, end with the stop, and total 11 per symbol + 13", () => {
  const w = code128Widths("ABC-12");
  const symbols = code128Values("ABC-12").length;
  assert.equal(w.reduce((s, n) => s + n, 0), symbols * 11 + 13);
  assert.equal(w.length % 2, 1, "odd count: begins and ends with a bar");
});

test("rejects what cannot be printed", () => {
  assert.throws(() => code128Values(""));
  assert.throws(() => code128Values("زيت"));
});
