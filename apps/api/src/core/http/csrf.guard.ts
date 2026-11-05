import { Inject, Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import { ENV, type Env } from "../../config/env";
import { AppError } from "./app-error";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence in depth, on top of SameSite=Strict session cookies:
 *  1. every state-changing request must carry `X-Requested-With: pos` (a custom header that
 *     a cross-site form or image can't send, and that forces a CORS preflight for scripts);
 *  2. if the browser sends an Origin, it must be one of ours.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly origins: Set<string>;

  constructor(@Inject(ENV) env: Env) {
    this.origins = new Set(env.APP_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean));
  }

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (SAFE.has(req.method)) return true;
    if (req.headers["x-requested-with"] !== "pos") throw new AppError("csrf_failed");
    const origin = req.headers.origin;
    if (origin && !this.origins.has(origin) && origin !== `${req.protocol}://${req.headers.host}`) throw new AppError("csrf_failed");
    return true;
  }
}
