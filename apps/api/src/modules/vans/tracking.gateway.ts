import { Inject, Logger } from "@nestjs/common";
import { WebSocketGateway, type OnGatewayConnection, type OnGatewayDisconnect } from "@nestjs/websockets";
import { trackClientMessage, type PermissionKey } from "@pos/shared";
import type { IncomingMessage } from "node:http";
import type { RawData, WebSocket } from "ws";
import { ENV, type Env } from "../../config/env";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { SessionService } from "../auth/session.service";
import { TrackingHub, send } from "./tracking.hub";
import { VansService } from "./vans.service";

/** a message bigger than this is not a position */
const MAX_MESSAGE_BYTES = 2048;
/** at most this many messages per second per socket; the rest are dropped */
const MAX_PER_SECOND = 5;
/** the session and permission are checked again this often, so a sign-out or role change cuts the socket */
const RECHECK_MS = 60_000;
const PING_MS = 30_000;

type Mode = "map" | "driver";

interface Conn {
  mode: Mode;
  employeeId: string;
  sessionId: string;
  branchId: string;
  alive: boolean;
  checkedAt: number;
  windowStart: number;
  inWindow: number;
  timer: NodeJS.Timeout;
}

/** Close codes the web app understands (4xxx is free for applications). */
export const CLOSE = { unauthenticated: 4401, forbidden: 4403, bad: 4400 } as const;

function cookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/**
 * The live tracking socket, at /api/vans/socket?as=driver|map&branch=<id>.
 *
 * Same security as the HTTP API: the session cookie (SameSite=Strict, HttpOnly) is required, the
 * Origin must be ours (no cross-site socket hijacking), the branch must be one the employee may
 * act in, and the permission is checked for that branch: vans.track_self to send positions,
 * vans.view_map to watch. A driver can only send for their own open trip.
 */
@WebSocketGateway({ path: "/api/vans/socket" })
export class TrackingGateway implements OnGatewayConnection<WebSocket>, OnGatewayDisconnect<WebSocket> {
  private readonly log = new Logger("Tracking");
  private readonly conns = new WeakMap<WebSocket, Conn>();
  private readonly origins: Set<string>;

  constructor(
    @Inject(ENV) env: Env,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    private readonly db: PrismaService,
    private readonly vans: VansService,
    private readonly hub: TrackingHub,
  ) {
    this.origins = new Set(env.APP_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean));
  }

  /** who it is if allowed, else the close code */
  private async check(employeeId: string | null, sessionToken: string | undefined, branchId: string, mode: Mode): Promise<{ code: number } | { employeeId: string; sessionId: string }> {
    const session = await this.sessions.resolveToken(sessionToken);
    if (!session || (employeeId && session.employeeId !== employeeId)) return { code: CLOSE.unauthenticated };
    const e = await this.db.employee.findUnique({ where: { id: session.employeeId } });
    if (!e || !e.active || e.mustChangePassword) return { code: CLOSE.unauthenticated };
    if (!(await this.access.branchesFor(e.id)).includes(branchId)) return { code: CLOSE.forbidden };
    const need: PermissionKey = mode === "driver" ? "vans.track_self" : "vans.view_map";
    if (!(await this.access.effective(e.id, branchId))[need]) return { code: CLOSE.forbidden };
    return { employeeId: e.id, sessionId: session.id };
  }

  async handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
    // messages that arrive before the checks finish are ignored (the client waits for "ready")
    ws.on("message", (data: RawData) => void this.onMessage(ws, data));
    ws.on("pong", () => {
      const c = this.conns.get(ws);
      if (c) c.alive = true;
    });
    try {
      const origin = req.headers.origin;
      const host = req.headers.host ?? "";
      if (!origin || !(this.origins.has(origin) || origin === `http://${host}` || origin === `https://${host}`)) {
        return ws.close(CLOSE.forbidden, "origin");
      }
      const url = new URL(req.url ?? "", "http://x");
      const mode = url.searchParams.get("as");
      const branchId = url.searchParams.get("branch") ?? "";
      if ((mode !== "map" && mode !== "driver") || !/^[A-Za-z0-9_-]{1,64}$/.test(branchId)) return ws.close(CLOSE.bad, "bad request");

      const token = cookie(req.headers.cookie, this.sessions.cookieName);
      const ok = await this.check(null, token, branchId, mode);
      if ("code" in ok) return ws.close(ok.code);
      if (ws.readyState !== ws.OPEN) return;

      const timer = setInterval(() => void this.recheck(ws, token), PING_MS);
      timer.unref();
      this.conns.set(ws, { mode, branchId, employeeId: ok.employeeId, sessionId: ok.sessionId, alive: true, checkedAt: Date.now(), windowStart: 0, inWindow: 0, timer });
      if (mode === "map") this.hub.addViewer(branchId, ws);
      send(ws, { t: "ready" });
    } catch (err) {
      this.log.warn(`socket refused: ${String(err)}`);
      ws.close(1011);
    }
  }

  handleDisconnect(ws: WebSocket): void {
    const c = this.conns.get(ws);
    if (!c) return;
    clearInterval(c.timer);
    if (c.mode === "map") this.hub.removeViewer(c.branchId, ws);
    else this.hub.removeDriver(ws);
    this.conns.delete(ws);
  }

  /** keep-alive ping, and every RECHECK_MS the session and permission again */
  private async recheck(ws: WebSocket, token: string | undefined): Promise<void> {
    const c = this.conns.get(ws);
    if (!c) return;
    if (!c.alive) return ws.terminate();
    c.alive = false;
    ws.ping();
    if (Date.now() - c.checkedAt < RECHECK_MS) return;
    c.checkedAt = Date.now();
    const ok = await this.check(c.employeeId, token, c.branchId, c.mode).catch(() => ({ code: 1011 }));
    if ("code" in ok) ws.close(ok.code);
  }

  private async onMessage(ws: WebSocket, data: RawData): Promise<void> {
    const c = this.conns.get(ws);
    if (!c) return;
    const size = Array.isArray(data) ? data.reduce((n, b) => n + b.length, 0) : (data as Buffer | ArrayBuffer).byteLength;
    if (size > MAX_MESSAGE_BYTES) return ws.close(CLOSE.bad, "too big");
    const now = Date.now();
    if (now - c.windowStart >= 1000) {
      c.windowStart = now;
      c.inWindow = 0;
    }
    if (++c.inWindow > MAX_PER_SECOND) return;

    let parsed;
    try {
      parsed = trackClientMessage.safeParse(JSON.parse(data.toString()));
    } catch {
      return send(ws, { t: "error", code: "bad_message" });
    }
    if (!parsed.success) return send(ws, { t: "error", code: "bad_message" });
    const msg = parsed.data;
    if (msg.t === "ping") return send(ws, { t: "pong" });
    if (c.mode !== "driver") return send(ws, { t: "error", code: "forbidden" });

    const trip = await this.vans.tripForDriver(msg.tripId, c.employeeId);
    if (!trip || trip.branchId !== c.branchId) return send(ws, { t: "ended", tripId: msg.tripId });
    this.hub.setDriver(trip.id, ws);
    try {
      await this.vans.ingest(trip, msg.fix);
    } catch (err) {
      this.log.warn(`position not saved: ${String(err)}`);
    }
  }
}
