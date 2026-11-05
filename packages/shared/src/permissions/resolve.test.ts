import { test } from "node:test";
import assert from "node:assert/strict";
import { resolvePermissions, withinLimit, type RoleAssignment } from "./resolve.js";
import { PERMISSIONS } from "./catalogue.js";

const role = (permissions: RoleAssignment["permissions"], branchId: string | null = null, active = true): RoleAssignment => ({
  branchId,
  active,
  permissions,
});

test("owner holds every permission, unlimited, everywhere", () => {
  const r = resolvePermissions({ isOwner: true, roles: [], overrides: [], branchId: null });
  assert.equal(Object.keys(r).length, PERMISSIONS.length);
  assert.deepEqual(r["sell.void"], { limit: null, scope: "ALL" });
});

test("no roles means no permissions", () => {
  assert.deepEqual(resolvePermissions({ isOwner: false, roles: [], overrides: [], branchId: "b1" }), {});
});

test("roles merge to the widest limit and scope", () => {
  const r = resolvePermissions({
    isOwner: false,
    branchId: "b1",
    overrides: [],
    roles: [
      role([{ key: "sell.discount", limit: 500, scope: "BRANCH" }, { key: "sales.view", limit: null, scope: "OWN" }]),
      role([{ key: "sell.discount", limit: 2000, scope: "BRANCH" }, { key: "sales.view", limit: null, scope: "ALL" }]),
    ],
  });
  assert.equal(r["sell.discount"]?.limit, 2000);
  assert.equal(r["sales.view"]?.scope, "ALL");
});

test("an unlimited grant beats a limited one", () => {
  const r = resolvePermissions({
    isOwner: false,
    branchId: null,
    overrides: [],
    roles: [role([{ key: "sell.void", limit: 100, scope: "BRANCH" }]), role([{ key: "sell.void", limit: null, scope: "BRANCH" }])],
  });
  assert.equal(r["sell.void"]?.limit, null);
});

test("a role bound to another branch does not apply", () => {
  const r = resolvePermissions({
    isOwner: false,
    branchId: "b1",
    overrides: [],
    roles: [role([{ key: "sell", limit: null, scope: "BRANCH" }], "b2")],
  });
  assert.equal(r.sell, undefined);
});

test("inactive roles do not apply", () => {
  const r = resolvePermissions({
    isOwner: false,
    branchId: null,
    overrides: [],
    roles: [role([{ key: "sell", limit: null, scope: "BRANCH" }], null, false)],
  });
  assert.equal(r.sell, undefined);
});

test("DENY override removes a permission a role gave", () => {
  const r = resolvePermissions({
    isOwner: false,
    branchId: null,
    roles: [role([{ key: "sell.void", limit: null, scope: "BRANCH" }])],
    overrides: [{ key: "sell.void", effect: "DENY", limit: null, scope: "BRANCH" }],
  });
  assert.equal(r["sell.void"], undefined);
});

test("GRANT override replaces the role's grant", () => {
  const r = resolvePermissions({
    isOwner: false,
    branchId: null,
    roles: [role([{ key: "sell.discount", limit: 2000, scope: "BRANCH" }])],
    overrides: [{ key: "sell.discount", effect: "GRANT", limit: 300, scope: "BRANCH" }],
  });
  assert.equal(r["sell.discount"]?.limit, 300);
});

test("unknown keys are never granted", () => {
  const r = resolvePermissions({
    isOwner: false,
    branchId: null,
    roles: [role([{ key: "everything.please", limit: null, scope: "ALL" }])],
    overrides: [{ key: "root", effect: "GRANT", limit: null, scope: "ALL" }],
  });
  assert.deepEqual(r, {});
});

test("limits and scopes on permissions that do not support them are dropped", () => {
  const r = resolvePermissions({
    isOwner: false,
    branchId: null,
    overrides: [],
    roles: [role([{ key: "sell", limit: 5, scope: "ALL" }])],
  });
  assert.deepEqual(r.sell, { limit: null, scope: "BRANCH" });
});

test("withinLimit", () => {
  assert.equal(withinLimit(undefined, 1), false);
  assert.equal(withinLimit({ limit: null, scope: "BRANCH" }, 1e12), true);
  assert.equal(withinLimit({ limit: 500, scope: "BRANCH" }, 500), true);
  assert.equal(withinLimit({ limit: 500, scope: "BRANCH" }, 501), false);
});
