import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSearch } from "./normalize.js";

test("Arabic spelling variants and tashkeel are ignored", () => {
  assert.equal(normalizeSearch("منظّف أرضيات"), normalizeSearch("منظف ارضيات"));
  assert.equal(normalizeSearch("مكنسة"), normalizeSearch("مكنسه"));
  assert.equal(normalizeSearch("مستشفى"), normalizeSearch("مستشفي"));
  assert.equal(normalizeSearch("إسفنجة"), normalizeSearch("اسفنجه"));
  assert.equal(normalizeSearch("مـــعـــطـــر"), normalizeSearch("معطر"));
});

test("Latin is case-insensitive, digits unified, punctuation dropped", () => {
  assert.equal(normalizeSearch("Floor Cleaner 750ML"), "floor cleaner 750ml");
  assert.equal(normalizeSearch("٧٥٠ مل"), "750 مل");
  assert.equal(normalizeSearch("Mr. Glassy — 700ml"), "mr glassy 700ml");
});
