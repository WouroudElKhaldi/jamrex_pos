import { Injectable } from "@nestjs/common";
import type { Employee, EmployeePermissionOverride, EmployeeRole } from "@prisma/client";
import type { EmployeeCreateInput, EmployeeDto, EmployeeUpdateInput, ResetPasswordInput } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { hashPassword } from "../../core/security/password";
import { AuditService } from "../audit/audit.service";
import { SessionService } from "../auth/session.service";
import { AccessService } from "./access.service";

type Row = Employee & { roles: EmployeeRole[]; overrides: EmployeePermissionOverride[]; sessions: { lastSeenAt: Date }[] };

const include = {
  roles: true,
  overrides: true,
  sessions: { select: { lastSeenAt: true }, orderBy: { lastSeenAt: "desc" as const }, take: 1 },
};

const toDto = (e: Row): EmployeeDto => ({
  id: e.id,
  displayName: e.displayName,
  username: e.username,
  email: e.email,
  isOwner: e.isOwner,
  active: e.active,
  locked: !!e.lockedUntil && e.lockedUntil.getTime() > Date.now(),
  roles: e.roles.map((r) => ({ roleId: r.roleId, branchId: r.branchId })),
  overrides: e.overrides.map((o) => ({ key: o.key, effect: o.effect, limit: o.limit === null ? null : Number(o.limit), scope: o.scope })),
  lastSeenAt: e.sessions[0]?.lastSeenAt.toISOString() ?? null,
  createdAt: e.createdAt.toISOString(),
});

/** What the audit log keeps about an employee (never hashes). */
const snapshot = (e: Row) => {
  const { sessions: _s, passwordHash: _p, pinHash: _pin, ...rest } = e;
  return { ...rest, overrides: e.overrides.map((o) => ({ ...o, limit: o.limit === null ? null : Number(o.limit) })) };
};

@Injectable()
export class EmployeesService {
  constructor(
    private readonly db: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
  ) {}

  async list(): Promise<EmployeeDto[]> {
    return (await this.db.employee.findMany({ include, orderBy: [{ active: "desc" }, { displayName: "asc" }] })).map(toDto);
  }

  async get(id: string): Promise<EmployeeDto> {
    const e = await this.db.employee.findUnique({ where: { id }, include });
    if (!e) throw new AppError("not_found");
    return toDto(e);
  }

  /**
   * Guards shared by create/update:
   *  - nobody changes their own roles, overrides or active flag (no self-promotion, no self-lockout);
   *  - only an owner can change an owner;
   *  - you can only hand out what you hold: every permission in the assigned roles and overrides;
   *  - referenced roles and branches must exist.
   */
  private async assertAllowed(tx: Tx, input: EmployeeUpdateInput, target: Employee | null): Promise<void> {
    const ctx = RequestContextStore.get();
    const actor = ctx.actor!;
    if (target && target.id === actor.employeeId) throw new AppError("forbidden", { _: ["cannot_edit_self"] });
    if (target?.isOwner && !actor.isOwner) throw new AppError("forbidden", { _: ["owner_only"] });

    const roleIds = [...new Set(input.roles.map((r) => r.roleId))];
    const roles = await tx.role.findMany({ where: { id: { in: roleIds } }, include: { permissions: true } });
    if (roles.length !== roleIds.length) throw new AppError("validation_failed", { roles: ["unknown_role"] });
    const branchIds = [...new Set(input.roles.map((r) => r.branchId).filter((b): b is string => b !== null))];
    if ((await tx.branch.count({ where: { id: { in: branchIds } } })) !== branchIds.length)
      throw new AppError("validation_failed", { roles: ["unknown_branch"] });
    if (new Set(input.overrides.map((o) => o.key)).size !== input.overrides.length)
      throw new AppError("validation_failed", { overrides: ["duplicate_permission"] });

    const permissions = ctx.permissions ?? (await this.access.effective(actor.employeeId, ctx.branchId, tx));
    const granting = [
      ...roles.flatMap((r) => r.permissions.map((p) => ({ key: p.key, limit: p.limit === null ? null : Number(p.limit), scope: p.scope }))),
      ...input.overrides,
    ];
    this.access.assertCanGrant({ isOwner: actor.isOwner, permissions }, granting);
  }

  async create(input: EmployeeCreateInput): Promise<EmployeeDto> {
    if (input.password.toLowerCase().includes(input.username))
      throw new AppError("validation_failed", { password: ["password_contains_username"] });
    const passwordHash = await hashPassword(input.password);
    return this.db.write(async (tx) => {
      await this.assertAllowed(tx, input, null);
      const e = await tx.employee.create({
        data: {
          username: input.username,
          displayName: input.displayName,
          email: input.email,
          active: input.active,
          passwordHash,
          // the admin chose this password, so the employee must replace it on first sign-in
          mustChangePassword: true,
          roles: { create: input.roles.map((r) => ({ roleId: r.roleId, branchId: r.branchId })) },
          overrides: { create: input.overrides.map((o) => ({ ...o, limit: o.limit === null ? null : BigInt(o.limit) })) },
        },
        include,
      });
      await this.audit.record(tx, { action: "employee.create", entity: "employee", entityId: e.id, summary: e.displayName, after: snapshot(e) });
      return toDto(e);
    });
  }

  async update(id: string, input: EmployeeUpdateInput): Promise<EmployeeDto> {
    return this.db.write(async (tx) => {
      const before = await tx.employee.findUnique({ where: { id }, include });
      if (!before) throw new AppError("not_found");
      await this.assertAllowed(tx, input, before);
      if (before.isOwner && before.active && !input.active && (await tx.employee.count({ where: { isOwner: true, active: true } })) <= 1)
        throw new AppError("last_owner");

      await tx.employeeRole.deleteMany({ where: { employeeId: id } });
      await tx.employeePermissionOverride.deleteMany({ where: { employeeId: id } });
      const after = await tx.employee.update({
        where: { id },
        data: {
          username: input.username,
          displayName: input.displayName,
          email: input.email,
          active: input.active,
          roles: { create: input.roles.map((r) => ({ roleId: r.roleId, branchId: r.branchId })) },
          overrides: { create: input.overrides.map((o) => ({ ...o, limit: o.limit === null ? null : BigInt(o.limit) })) },
        },
        include,
      });
      // deactivating someone ends every session they have, immediately
      if (!after.active) await this.sessions.revoke(tx, { employeeId: id });
      await this.audit.record(tx, {
        action: before.active && !after.active ? "employee.deactivate" : "employee.update",
        entity: "employee",
        entityId: id,
        summary: after.displayName,
        before: snapshot(before),
        after: snapshot(after),
      });
      return toDto(after);
    });
  }

  /** Sets a temporary password, unlocks the account and signs the person out everywhere. */
  async resetPassword(id: string, input: ResetPasswordInput): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    const target = await this.db.employee.findUnique({ where: { id } });
    if (!target) throw new AppError("not_found");
    if (target.id === actor.employeeId) throw new AppError("forbidden", { _: ["use_change_password"] });
    if (target.isOwner && !actor.isOwner) throw new AppError("forbidden", { _: ["owner_only"] });
    const passwordHash = await hashPassword(input.password);
    await this.db.write(async (tx) => {
      await tx.employee.update({
        where: { id },
        data: { passwordHash, mustChangePassword: true, failedLogins: 0, lockedUntil: null, passwordChangedAt: new Date() },
      });
      await this.sessions.revoke(tx, { employeeId: id });
      await this.audit.record(tx, { action: "employee.password_reset", entity: "employee", entityId: id, summary: target.displayName });
    });
  }

  /** Signs someone out of every device (e.g. a lost phone). */
  async revokeSessions(id: string): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    const target = await this.db.employee.findUnique({ where: { id } });
    if (!target) throw new AppError("not_found");
    if (target.isOwner && !actor.isOwner) throw new AppError("forbidden", { _: ["owner_only"] });
    await this.db.write(async (tx) => {
      const { count } = await this.sessions.revoke(tx, { employeeId: id });
      await this.audit.record(tx, { action: "employee.sessions_revoked", entity: "employee", entityId: id, summary: `${target.displayName}: ${count} session(s)` });
    });
  }
}
