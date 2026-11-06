import { Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { permissionDef, type PermissionKey } from "@pos/shared";
import type { Request } from "express";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { ALLOW_PASSWORD_CHANGE_PENDING, ANY_PERMISSION, IS_PUBLIC, REQUIRED_PERMISSIONS } from "./decorators";
import { SessionService } from "./session.service";

/**
 * Global guard, runs on every route:
 *  1. public routes pass;
 *  2. otherwise a valid session is required, for an active employee;
 *  3. the X-Branch-Id header must be a branch this employee may act in;
 *  4. while a password change is pending, only the routes needed to change it are open;
 *  5. every permission named by @RequirePermission must be held in that branch.
 * Deny by default: a route with no decorator still needs a signed-in user.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    private readonly db: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const ctx = RequestContextStore.get();

    const session = await this.sessions.resolve(req);
    if (!session) throw new AppError("unauthenticated");
    const e = await this.db.employee.findUnique({ where: { id: session.employeeId } });
    if (!e || !e.active) throw new AppError("unauthenticated");

    ctx.actor = {
      employeeId: e.id,
      displayName: e.displayName,
      isOwner: e.isOwner,
      sessionId: session.id,
      mustChangePassword: e.mustChangePassword,
    };

    const header = req.headers["x-branch-id"];
    const allowed = await this.access.branchesFor(e.id);
    if (typeof header === "string" && header.length > 0) {
      if (!allowed.includes(header)) throw new AppError("forbidden");
      ctx.branchId = header;
    } else {
      ctx.branchId = allowed[0] ?? null;
    }

    if (e.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE_PENDING, targets)) {
      throw new AppError("password_change_required");
    }

    const required = this.reflector.getAllAndOverride<PermissionKey[]>(REQUIRED_PERMISSIONS, targets) ?? [];
    if (required.length > 0) {
      ctx.permissions ??= await this.access.effective(e.id, ctx.branchId);
      for (const key of required) {
        if (!permissionDef(key)) throw new Error(`Unknown permission on route: ${key}`);
        if (!ctx.permissions[key]) throw new AppError("forbidden");
      }
    }
    const anyOf = this.reflector.getAllAndOverride<PermissionKey[]>(ANY_PERMISSION, targets) ?? [];
    if (anyOf.length > 0) {
      ctx.permissions ??= await this.access.effective(e.id, ctx.branchId);
      for (const key of anyOf) if (!permissionDef(key)) throw new Error(`Unknown permission on route: ${key}`);
      if (!anyOf.some((key) => ctx.permissions![key])) throw new AppError("forbidden");
    }
    return true;
  }
}
