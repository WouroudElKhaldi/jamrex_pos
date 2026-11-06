import { Injectable } from "@nestjs/common";
import {
  SALES_RULES_KEY,
  SCOPE_RANK,
  permissionDef,
  resolvePermissions,
  salesRulesInput,
  type EffectivePermissions,
  type PermissionKey,
  type Scope,
} from "@pos/shared";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";

const toNum = (v: bigint | null): number | null => (v === null ? null : Number(v));

/** Everything about "who may do what": resolving permissions and stopping privilege escalation. */
@Injectable()
export class AccessService {
  constructor(private readonly db: PrismaService) {}

  async effective(employeeId: string, branchId: string | null, tx: Tx = this.db): Promise<EffectivePermissions> {
    const e = await tx.employee.findUnique({
      where: { id: employeeId },
      include: { roles: { include: { role: { include: { permissions: true } } } }, overrides: true },
    });
    if (!e || !e.active) return {};
    const permissions = resolvePermissions({
      isOwner: e.isOwner,
      branchId,
      roles: e.roles.map((er) => ({
        branchId: er.branchId,
        active: er.role.active,
        permissions: er.role.permissions.map((p) => ({ key: p.key, limit: toNum(p.limit), scope: p.scope })),
      })),
      overrides: e.overrides.map((o) => ({ key: o.key, effect: o.effect, limit: toNum(o.limit), scope: o.scope })),
    });
    // The owner's "reps can take returns" switch: their own sales only, up to the limit set with it.
    // A person explicitly denied returns stays denied.
    if (permissions["rep.app"] && !permissions["sell.return"] && !e.overrides.some((o) => o.key === "sell.return" && o.effect === "DENY")) {
      const row = await tx.setting.findUnique({ where: { key: SALES_RULES_KEY } });
      const rules = salesRulesInput.safeParse(row?.value);
      if (rules.success && rules.data.repReturns) permissions["sell.return"] = { limit: rules.data.repReturnLimit, scope: "OWN" };
    }
    return permissions;
  }

  /** Branches an employee may act in: owners and all-branch roles → every active branch. */
  async branchesFor(employeeId: string): Promise<string[]> {
    const e = await this.db.employee.findUnique({ where: { id: employeeId }, include: { roles: { include: { role: true } } } });
    if (!e || !e.active) return [];
    const active = await this.db.branch.findMany({ where: { active: true }, select: { id: true }, orderBy: { createdAt: "asc" } });
    const activeRoles = e.roles.filter((r) => r.role.active);
    if (e.isOwner || activeRoles.some((r) => r.branchId === null)) return active.map((b) => b.id);
    const allowed = new Set(activeRoles.map((r) => r.branchId));
    return active.filter((b) => allowed.has(b.id)).map((b) => b.id);
  }

  /**
   * No privilege escalation: a non-owner can only hand out permissions they hold themselves,
   * with a limit no higher and a scope no wider than their own. Owners can grant anything.
   */
  assertCanGrant(
    granter: { isOwner: boolean; permissions: EffectivePermissions },
    grants: ReadonlyArray<{ key: string; limit: number | null; scope: Scope; effect?: "GRANT" | "DENY" }>,
  ): void {
    if (granter.isOwner) return;
    for (const g of grants) {
      if (g.effect === "DENY") continue; // removing access is never an escalation
      const def = permissionDef(g.key);
      const mine = granter.permissions[g.key as PermissionKey];
      if (!def || !mine) throw new AppError("forbidden", { [g.key]: ["cannot_grant_unheld"] });
      if (def.limit && mine.limit !== null && (g.limit === null || g.limit > mine.limit))
        throw new AppError("forbidden", { [g.key]: ["cannot_grant_higher_limit"] });
      if (def.scoped && SCOPE_RANK[g.scope] > SCOPE_RANK[mine.scope])
        throw new AppError("forbidden", { [g.key]: ["cannot_grant_wider_scope"] });
    }
  }
}
