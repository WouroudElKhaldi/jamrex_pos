import { Injectable } from "@nestjs/common";
import type { Role, RolePermission } from "@prisma/client";
import type { RoleDto, RoleInput } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AccessService } from "./access.service";

type RoleRow = Role & { permissions: RolePermission[]; _count: { employees: number } };

const toDto = (r: RoleRow): RoleDto => ({
  id: r.id,
  nameAr: r.nameAr,
  nameEn: r.nameEn,
  descriptionAr: r.descriptionAr,
  descriptionEn: r.descriptionEn,
  template: r.template,
  active: r.active,
  permissions: r.permissions
    .map((p) => ({ key: p.key, limit: p.limit === null ? null : Number(p.limit), scope: p.scope }))
    .sort((a, b) => a.key.localeCompare(b.key)),
  employeeCount: r._count.employees,
});

const include = { permissions: true, _count: { select: { employees: true } } } as const;

@Injectable()
export class RolesService {
  constructor(
    private readonly db: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<RoleDto[]> {
    return (await this.db.role.findMany({ include, orderBy: { createdAt: "asc" } })).map(toDto);
  }

  async get(id: string): Promise<RoleDto> {
    const r = await this.db.role.findUnique({ where: { id }, include });
    if (!r) throw new AppError("not_found");
    return toDto(r);
  }

  /** The person editing roles must hold what they hand out (see AccessService.assertCanGrant). */
  private async assertGrantable(input: RoleInput): Promise<void> {
    const ctx = RequestContextStore.get();
    const actor = ctx.actor!;
    const permissions = ctx.permissions ?? (await this.access.effective(actor.employeeId, ctx.branchId));
    this.access.assertCanGrant({ isOwner: actor.isOwner, permissions }, input.permissions);
  }

  async create(input: RoleInput): Promise<RoleDto> {
    await this.assertGrantable(input);
    return this.db.write(async (tx) => {
      const r = await tx.role.create({
        data: {
          nameAr: input.nameAr,
          nameEn: input.nameEn,
          descriptionAr: input.descriptionAr,
          descriptionEn: input.descriptionEn,
          active: input.active,
          permissions: { create: input.permissions.map((p) => ({ key: p.key, limit: p.limit === null ? null : BigInt(p.limit), scope: p.scope })) },
        },
        include,
      });
      const dto = toDto(r);
      await this.audit.record(tx, { action: "role.create", entity: "role", entityId: r.id, summary: r.nameEn, after: dto });
      return dto;
    });
  }

  async update(id: string, input: RoleInput): Promise<RoleDto> {
    await this.assertGrantable(input);
    const actor = RequestContextStore.get().actor!;
    return this.db.write(async (tx) => {
      const before = await tx.role.findUnique({ where: { id }, include });
      if (!before) throw new AppError("not_found");
      // non-owners can't edit a role they hold themselves (that would be editing their own access)
      if (!actor.isOwner && (await tx.employeeRole.count({ where: { roleId: id, employeeId: actor.employeeId } })) > 0)
        throw new AppError("forbidden", { _: ["cannot_edit_own_role"] });
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      const after = await tx.role.update({
        where: { id },
        data: {
          nameAr: input.nameAr,
          nameEn: input.nameEn,
          descriptionAr: input.descriptionAr,
          descriptionEn: input.descriptionEn,
          active: input.active,
          permissions: { create: input.permissions.map((p) => ({ key: p.key, limit: p.limit === null ? null : BigInt(p.limit), scope: p.scope })) },
        },
        include,
      });
      const dto = toDto(after);
      await this.audit.record(tx, { action: "role.update", entity: "role", entityId: id, summary: after.nameEn, before: toDto(before), after: dto });
      return dto;
    });
  }
}
