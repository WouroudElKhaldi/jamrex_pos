import { Inject, Injectable } from "@nestjs/common";
import type { Request, Response } from "express";
import { ENV, type Env } from "../../config/env";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { hashToken, newToken } from "../../core/security/tokens";

/** A session ends after 8 hours without activity, and after 7 days no matter what. */
const IDLE_MS = 8 * 60 * 60 * 1000;
const ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
/** lastSeenAt is written at most once a minute per session */
const TOUCH_EVERY_MS = 60 * 1000;

export interface ActiveSession {
  id: string;
  employeeId: string;
}

@Injectable()
export class SessionService {
  readonly cookieName: string;

  constructor(
    private readonly db: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {
    // __Host- cookies must be Secure, path=/ and host-only: they can't be set or shadowed by a subdomain
    this.cookieName = env.COOKIE_SECURE ? "__Host-pos_session" : "pos_session";
  }

  async create(tx: Tx, employeeId: string, meta: { ip: string; userAgent: string }): Promise<{ id: string; token: string }> {
    const token = newToken();
    const s = await tx.session.create({
      data: {
        tokenHash: hashToken(token, this.env.SESSION_SECRET),
        employeeId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        expiresAt: new Date(Date.now() + ABSOLUTE_MS),
      },
    });
    return { id: s.id, token };
  }

  /** Looks up the session behind a cookie; expired, idle or revoked sessions don't count. */
  resolve(req: Request): Promise<ActiveSession | null> {
    return this.resolveToken(req.cookies?.[this.cookieName]);
  }

  /** Same as resolve, from the raw cookie value (the tracking socket reads its own Cookie header). */
  async resolveToken(token: unknown): Promise<ActiveSession | null> {
    if (typeof token !== "string" || token.length < 40 || token.length > 64) return null;
    const s = await this.db.session.findUnique({ where: { tokenHash: hashToken(token, this.env.SESSION_SECRET) } });
    const now = Date.now();
    if (!s || s.revokedAt || s.expiresAt.getTime() <= now || now - s.lastSeenAt.getTime() > IDLE_MS) return null;
    if (now - s.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
      await this.db.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date(now) } });
    }
    return { id: s.id, employeeId: s.employeeId };
  }

  setCookie(res: Response, token: string): void {
    res.cookie(this.cookieName, token, {
      httpOnly: true,
      secure: this.env.COOKIE_SECURE,
      sameSite: "strict",
      path: "/",
      maxAge: ABSOLUTE_MS,
    });
  }

  clearCookie(res: Response): void {
    res.clearCookie(this.cookieName, { httpOnly: true, secure: this.env.COOKIE_SECURE, sameSite: "strict", path: "/" });
  }

  revoke(tx: Tx, where: { id?: string; employeeId?: string; exceptId?: string }): Promise<{ count: number }> {
    return tx.session.updateMany({
      where: {
        revokedAt: null,
        ...(where.id ? { id: where.id } : {}),
        ...(where.employeeId ? { employeeId: where.employeeId } : {}),
        ...(where.exceptId ? { id: { not: where.exceptId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
  }
}
