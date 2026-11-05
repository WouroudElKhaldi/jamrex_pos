import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, needsRehash, verifyPassword } from "./password";
import { hashToken, newToken } from "./tokens";

test("a hashed password verifies, a wrong one does not", async () => {
  const h = await hashPassword("correct horse battery");
  assert.match(h, /^scrypt\$32768\$8\$1\$/);
  assert.equal(await verifyPassword("correct horse battery", h), true);
  assert.equal(await verifyPassword("correct horse batterY", h), false);
});

test("two hashes of the same password differ (random salt)", async () => {
  assert.notEqual(await hashPassword("same password!"), await hashPassword("same password!"));
});

test("malformed stored hashes never verify", async () => {
  assert.equal(await verifyPassword("x", ""), false);
  assert.equal(await verifyPassword("x", "bcrypt$abc"), false);
});

test("weaker parameters are flagged for rehash", () => {
  assert.equal(needsRehash("scrypt$16384$8$1$a$b"), true);
  assert.equal(needsRehash("scrypt$32768$8$1$a$b"), false);
});

test("Unicode passwords are normalised (Arabic composed vs decomposed)", async () => {
  const h = await hashPassword("كلمةسرّطويلة");
  assert.equal(await verifyPassword("كلمةسرّطويلة".normalize("NFD"), h), true);
});

test("tokens are random and their hashes are keyed", () => {
  const t = newToken();
  assert.notEqual(t, newToken());
  assert.ok(t.length >= 43);
  assert.notEqual(hashToken(t, "a".repeat(48)), hashToken(t, "b".repeat(48)));
});
