import { Injectable, type NestMiddleware } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { RequestContextStore } from "./request-context";

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const requestId = randomUUID();
    res.setHeader("X-Request-Id", requestId);
    RequestContextStore.run(
      {
        requestId,
        // req.ip honours the configured trust-proxy hops only; X-Forwarded-For from clients is not trusted
        ip: (req.ip ?? "").slice(0, 64),
        userAgent: String(req.headers["user-agent"] ?? "").slice(0, 300),
        actor: null,
        branchId: null,
        permissions: null,
      },
      next,
    );
  }
}
