import { Injectable } from "@nestjs/common";
import { Prisma, type Coupon } from "@prisma/client";
import type { CouponDto, CouponInput, CouponRule, CouponStatus } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { localDay } from "../rates/rates.service";

const toRule = (c: Coupon): CouponRule => ({ id: c.id, code: c.code, kind: c.kind === "PERCENT" ? "percent" : "amount", value: c.value, minTotal: c.minTotal });

/** Coupons: codes that take a % or an amount off a cart. Uses are counted from sales not cancelled. */
@Injectable()
export class CouponsService {
  constructor(
    private readonly db: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async uses(tx: Tx, ids: string[]): Promise<Map<string, { n: number; off: number }>> {
    if (!ids.length) return new Map();
    const rows = await tx.$queryRaw<{ couponId: string; n: bigint; off: bigint }[]>`
      SELECT s."couponId", COUNT(*) AS n, COALESCE(SUM(s."couponOff"), 0) AS off FROM "Sale" s
      WHERE s."couponId" IN (${Prisma.join(ids)}) AND NOT EXISTS (SELECT 1 FROM "SaleVoid" v WHERE v."saleId" = s."id")
      GROUP BY s."couponId"`;
    return new Map(rows.map((r) => [r.couponId, { n: Number(r.n), off: Number(r.off) }]));
  }

  private statusOf(c: Coupon, used: number, today: string): CouponStatus {
    if (!c.active) return "off";
    if (c.startsOn && c.startsOn > today) return "scheduled";
    if (c.endsOn && c.endsOn < today) return "ended";
    if (c.maxUses != null && used >= c.maxUses) return "used_up";
    return "running";
  }

  /** A code as the till or a sale sees it: refused unless it can be used right now. */
  async resolve(code: string, tx: Tx = this.db): Promise<CouponRule> {
    const c = await tx.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
    if (!c) throw new AppError("validation_failed", { couponCode: ["coupon_unknown"] });
    const used = (await this.uses(tx, [c.id])).get(c.id)?.n ?? 0;
    const status = this.statusOf(c, used, localDay(new Date()));
    if (status !== "running") throw new AppError("validation_failed", { couponCode: [`coupon_${status}`] });
    return toRule(c);
  }

  async list(): Promise<CouponDto[]> {
    const rows = await this.db.coupon.findMany({ orderBy: { createdAt: "desc" } });
    const used = await this.uses(this.db, rows.map((c) => c.id));
    const today = localDay(new Date());
    return rows.map((c) => {
      const u = used.get(c.id) ?? { n: 0, off: 0 };
      return { ...toRule(c), note: c.note, startsOn: c.startsOn, endsOn: c.endsOn, maxUses: c.maxUses, active: c.active, status: this.statusOf(c, u.n, today), uses: u.n, givenAway: u.off, actorName: c.actorName, createdAt: c.createdAt.toISOString() };
    });
  }

  private data(input: CouponInput) {
    return { code: input.code, note: input.note, kind: input.kind === "percent" ? ("PERCENT" as const) : ("AMOUNT" as const), value: input.value, minTotal: input.minTotal, startsOn: input.startsOn ?? null, endsOn: input.endsOn ?? null, maxUses: input.maxUses, active: input.active };
  }

  private async taken(code: string, id: string | null) {
    const other = await this.db.coupon.findUnique({ where: { code } });
    if (other && other.id !== id) throw new AppError("conflict", { code: ["coupon_code_taken"] });
  }

  async create(input: CouponInput): Promise<CouponDto> {
    const actor = RequestContextStore.get().actor!;
    await this.taken(input.code, null);
    const id = await this.db.write(async (tx) => {
      const c = await tx.coupon.create({ data: { ...this.data(input), actorName: actor.displayName } });
      await this.audit.record(tx, { action: "coupon.create", entity: "coupon", entityId: c.id, summary: `${c.code}: ${input.kind} ${input.value}`, after: input });
      return c.id;
    });
    return (await this.list()).find((c) => c.id === id)!;
  }

  async update(id: string, input: CouponInput): Promise<CouponDto> {
    const actor = RequestContextStore.get().actor!;
    await this.taken(input.code, id);
    await this.db.write(async (tx) => {
      const before = await tx.coupon.findUnique({ where: { id } });
      if (!before) throw new AppError("not_found");
      await tx.coupon.update({ where: { id }, data: { ...this.data(input), actorName: actor.displayName } });
      await this.audit.record(tx, { action: "coupon.update", entity: "coupon", entityId: id, summary: input.code, before, after: input });
    });
    return (await this.list()).find((c) => c.id === id)!;
  }
}
