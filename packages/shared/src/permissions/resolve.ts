import { PERMISSIONS, SCOPE_RANK, permissionDef, type PermissionKey, type Scope } from "./catalogue.js";

/** One permission an employee effectively holds in a given branch. */
export interface Grant {
  /** null = no limit */
  limit: number | null;
  scope: Scope;
}

export type EffectivePermissions = Partial<Record<PermissionKey, Grant>>;

export interface RoleAssignment {
  /** null = applies in every branch */
  branchId: string | null;
  active: boolean;
  permissions: ReadonlyArray<{ key: string; limit: number | null; scope: Scope }>;
}

export interface Override {
  key: string;
  effect: "GRANT" | "DENY";
  limit: number | null;
  scope: Scope;
}

export interface ResolveInput {
  isOwner: boolean;
  roles: readonly RoleAssignment[];
  overrides: readonly Override[];
  /** the branch the employee is acting in; null = no branch context (only all-branch roles apply) */
  branchId: string | null;
}

/** Larger limit wins; no limit (null) beats any number. */
function widerLimit(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return Math.max(a, b);
}

function widerScope(a: Scope, b: Scope): Scope {
  return SCOPE_RANK[a] >= SCOPE_RANK[b] ? a : b;
}

/** Drops limits/scopes that make no sense for a permission, so stored junk can never widen access. */
function normalise(key: PermissionKey, limit: number | null, scope: Scope): Grant {
  const def = permissionDef(key)!;
  return {
    limit: def.limit ? limit : null,
    scope: def.scoped ? scope : "BRANCH",
  };
}

/**
 * Works out exactly what an employee may do in one branch.
 *
 * Rules, in order:
 *  1. Owners hold every permission, unlimited, across all branches.
 *  2. Active roles that apply to this branch (or to all branches) are merged:
 *     the widest limit and the widest scope win.
 *  3. Per-employee overrides come last: DENY removes a permission, GRANT replaces it.
 *  4. Unknown keys (e.g. from an older version) are ignored, never granted.
 */
export function resolvePermissions(input: ResolveInput): EffectivePermissions {
  const out: EffectivePermissions = {};

  if (input.isOwner) {
    for (const d of PERMISSIONS) out[d.key] = { limit: null, scope: "ALL" };
    return out;
  }

  for (const role of input.roles) {
    if (!role.active) continue;
    if (role.branchId !== null && role.branchId !== input.branchId) continue;
    for (const rp of role.permissions) {
      if (!permissionDef(rp.key)) continue;
      const key = rp.key as PermissionKey;
      const next = normalise(key, rp.limit, rp.scope);
      const prev = out[key];
      out[key] = prev ? { limit: widerLimit(prev.limit, next.limit), scope: widerScope(prev.scope, next.scope) } : next;
    }
  }

  for (const o of input.overrides) {
    if (!permissionDef(o.key)) continue;
    const key = o.key as PermissionKey;
    if (o.effect === "DENY") delete out[key];
    else out[key] = normalise(key, o.limit, o.scope);
  }

  return out;
}

/** True when the grant covers `amount` (a value in the permission's limit unit). */
export function withinLimit(grant: Grant | undefined, amount: number): boolean {
  if (!grant) return false;
  return grant.limit === null || amount <= grant.limit;
}
