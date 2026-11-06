import { Injectable } from "@nestjs/common";
import { DEFAULT_APPEARANCE, appearanceInput, type Appearance, type ChangePasswordInput, type LoginInput, type MeDto, type SessionDto } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
import { dummyHash, hashPassword, needsRehash, verifyPassword } from "../../core/security/password";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { toBranchDto, toBusinessDto } from "../business/business.mapper";
import { SessionService } from "./session.service";

/** After 5 wrong passwords an account locks for 15 minutes, doubling each time (max 24 h). */
const MAX_FAILS = 5;
const BASE_LOCK_MS = 15 * 60 * 1000;
const MAX_LOCK_MS = 24 * 60 * 60 * 1000;
/** One IP gets 30 failed sign-ins per 15 minutes across all usernames (stops spraying). */
const IP_WINDOW_MS = 15 * 60 * 1000;
const IP_MAX_FAILS = 30;

@Injectable()
export class AuthService {
  constructor(
    private readonly db: PrismaService,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async login(input: LoginInput): Promise<{ token: string }> {
    const ctx = RequestContextStore.get();
    const since = new Date(Date.now() - IP_WINDOW_MS);
    const ipFails = await this.db.loginAttempt.count({ where: { ip: ctx.ip, ok: false, createdAt: { gte: since } } });
    if (ipFails >= IP_MAX_FAILS) throw new AppError("too_many_attempts");

    const e = await this.db.employee.findUnique({ where: { username: input.username } });
    // always run one hash so response time doesn't reveal whether the username exists
    const ok = await verifyPassword(input.password, e?.passwordHash ?? (await dummyHash()));

    if (e?.lockedUntil && e.lockedUntil.getTime() > Date.now()) {
      await this.db.loginAttempt.create({ data: { username: input.username, ip: ctx.ip, ok: false } });
      throw new AppError("account_locked");
    }

    if (!e || !e.active || !ok) {
      await this.db.write(async (tx) => {
        await tx.loginAttempt.create({ data: { username: input.username, ip: ctx.ip, ok: false } });
        if (e && e.active) {
          const fails = e.failedLogins + 1;
          const lockedUntil =
            fails >= MAX_FAILS ? new Date(Date.now() + Math.min(BASE_LOCK_MS * 2 ** (fails - MAX_FAILS), MAX_LOCK_MS)) : null;
          await tx.employee.update({ where: { id: e.id }, data: { failedLogins: fails, lockedUntil } });
          await this.audit.record(tx, {
            action: lockedUntil ? "auth.locked" : "auth.failed",
            entity: "employee",
            entityId: e.id,
            actorId: null,
            actorName: e.displayName,
            summary: lockedUntil ? `Account locked after ${fails} failed sign-ins` : "Failed sign-in",
          });
        }
      });
      throw new AppError("invalid_credentials");
    }

    const upgraded = needsRehash(e.passwordHash) ? await hashPassword(input.password) : undefined;
    return this.db.write(async (tx) => {
      await tx.loginAttempt.create({ data: { username: input.username, ip: ctx.ip, ok: true } });
      await tx.employee.update({
        where: { id: e.id },
        data: { failedLogins: 0, lockedUntil: null, ...(upgraded ? { passwordHash: upgraded } : {}) },
      });
      const s = await this.sessions.create(tx, e.id, { ip: ctx.ip, userAgent: ctx.userAgent });
      await this.audit.record(tx, { action: "auth.login", entity: "employee", entityId: e.id, actorId: e.id, actorName: e.displayName });
      return { token: s.token };
    });
  }

  async logout(): Promise<void> {
    const { actor } = RequestContextStore.get();
    if (!actor) return;
    await this.db.write(async (tx) => {
      await this.sessions.revoke(tx, { id: actor.sessionId });
      await this.audit.record(tx, { action: "auth.logout", entity: "employee", entityId: actor.employeeId });
    });
    await this.db.pushSubscription.deleteMany({ where: { sessionId: actor.sessionId } });
  }

  async me(): Promise<MeDto> {
    const ctx = RequestContextStore.get();
    const actor = ctx.actor!;
    const [e, business, branchIds] = await Promise.all([
      this.db.employee.findUniqueOrThrow({ where: { id: actor.employeeId } }),
      this.db.business.findFirstOrThrow(),
      this.access.branchesFor(actor.employeeId),
    ]);
    const branches = await this.db.branch.findMany({ where: { id: { in: branchIds } }, orderBy: { createdAt: "asc" } });
    const branchId = ctx.branchId ?? branches[0]?.id ?? null;
    return {
      id: e.id,
      displayName: e.displayName,
      username: e.username,
      isOwner: e.isOwner,
      locale: (e.locale as "ar" | "en" | null) ?? null,
      mustChangePassword: e.mustChangePassword,
      branchId,
      branches: branches.map(toBranchDto),
      permissions: await this.access.effective(e.id, branchId),
      business: toBusinessDto(business),
      appearance: { ...DEFAULT_APPEARANCE, ...(appearanceInput.partial().safeParse(e.appearance).data ?? {}) },
    };
  }

  async setAppearance(appearance: Appearance): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    await this.db.employee.update({ where: { id: actor.employeeId }, data: { appearance } });
  }

  /** Changing your password signs out every other session of yours. */
  async changePassword(input: ChangePasswordInput): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    const e = await this.db.employee.findUniqueOrThrow({ where: { id: actor.employeeId } });
    if (!(await verifyPassword(input.current, e.passwordHash))) throw new AppError("invalid_credentials");
    if (input.next.toLowerCase().includes(e.username)) throw new AppError("validation_failed", { next: ["password_contains_username"] });
    const passwordHash = await hashPassword(input.next);
    await this.db.write(async (tx) => {
      await tx.employee.update({
        where: { id: e.id },
        data: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date() },
      });
      await this.sessions.revoke(tx, { employeeId: e.id, exceptId: actor.sessionId });
      await this.audit.record(tx, { action: "auth.password_changed", entity: "employee", entityId: e.id });
    });
  }

  async setLocale(locale: "ar" | "en"): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    await this.db.employee.update({ where: { id: actor.employeeId }, data: { locale } });
  }

  async mySessions(): Promise<SessionDto[]> {
    const actor = RequestContextStore.get().actor!;
    const rows = await this.db.session.findMany({
      where: { employeeId: actor.employeeId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
    });
    return rows.map((s) => ({
      id: s.id,
      ip: s.ip,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      current: s.id === actor.sessionId,
    }));
  }

  async revokeMySession(id: string): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    await this.db.write(async (tx) => {
      const s = await tx.session.findFirst({ where: { id, employeeId: actor.employeeId } });
      if (!s) throw new AppError("not_found");
      await this.sessions.revoke(tx, { id });
      await this.audit.record(tx, { action: "auth.session_revoked", entity: "session", entityId: id });
    });
  }
}
