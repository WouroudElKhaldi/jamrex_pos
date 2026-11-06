import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AuditEventDto, Page } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string | null;
  summary?: string;
  before?: unknown;
  after?: unknown;
  /** for events before anyone is signed in (sign-in, setup) */
  actorName?: string;
  actorId?: string | null;
}

/** Fields that must never be copied into the audit log. */
const SECRET_KEYS = new Set(["passwordHash", "pinHash", "password", "tokenHash", "current", "next"]);

function redact(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (value === undefined || value === null) return Prisma.JsonNull;
  return JSON.parse(
    JSON.stringify(value, (k, v) => (SECRET_KEYS.has(k) ? "[redacted]" : typeof v === "bigint" ? Number(v) : v)),
  ) as Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  constructor(private readonly db: PrismaService) {}

  /** Writes an audit row inside the caller's transaction, so the change and its record succeed or fail together. */
  async record(tx: Tx, entry: AuditEntry): Promise<void> {
    const ctx = RequestContextStore.tryGet();
    await tx.auditEvent.create({
      data: {
        actorId: entry.actorId !== undefined ? entry.actorId : (ctx?.actor?.employeeId ?? null),
        actorName: entry.actorName ?? ctx?.actor?.displayName ?? "System",
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        branchId: ctx?.branchId ?? null,
        summary: entry.summary ?? "",
        before: redact(entry.before),
        after: redact(entry.after),
        ip: ctx?.ip ?? "",
        userAgent: ctx?.userAgent ?? "",
      },
    });
  }

  async list(q: { cursor?: string; page?: number; limit: number; entity?: string; actorId?: string; action?: string; actor?: string; q?: string; from?: Date; to?: Date }): Promise<Page<AuditEventDto>> {
    const where: Prisma.AuditEventWhereInput = {
      entity: q.entity,
      actorId: q.actorId,
      ...(q.action ? { action: { contains: q.action, mode: "insensitive" } } : {}),
      ...(q.actor ? { actorName: { contains: q.actor, mode: "insensitive" } } : {}),
      ...(q.q ? { summary: { contains: q.q, mode: "insensitive" } } : {}),
      ...(q.from || q.to ? { at: { gte: q.from, lt: q.to } } : {}),
    };
    const total = q.page ? await this.db.auditEvent.count({ where }) : undefined;
    const rows = await this.db.auditEvent.findMany({
      where,
      orderBy: { id: "desc" },
      take: q.limit + 1,
      ...(q.page ? { skip: (q.page - 1) * q.limit } : {}),
      ...(!q.page && q.cursor ? { cursor: { id: BigInt(q.cursor) }, skip: 1 } : {}),
    });
    const items = rows.slice(0, q.limit);
    return {
      total,
      items: items.map((r) => ({
        id: r.id.toString(),
        at: r.at.toISOString(),
        actorName: r.actorName,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        summary: r.summary,
        before: r.before,
        after: r.after,
        ip: r.ip,
      })),
      nextCursor: rows.length > q.limit ? items[items.length - 1]!.id.toString() : null,
    };
  }
}
