import { Injectable } from "@nestjs/common";
import type { Discount, Item, Pack } from "@prisma/client";
import { bestDiscount, type DiscountDto, type DiscountInput, type DiscountRule, type DiscountScope, type DiscountStatus, type RunningDiscountsDto } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { localDay } from "../rates/rates.service";

const SCOPE: Record<DiscountScope, Discount["scope"]> = { all: "ALL", category: "CATEGORY", item: "ITEM" };
const scopeOf = (s: Discount["scope"]): DiscountScope => (s === "ALL" ? "all" : s === "CATEGORY" ? "category" : "item");

function statusOf(d: Discount, today: string): DiscountStatus {
  if (!d.active) return "off";
  if (d.startsOn && d.startsOn > today) return "scheduled";
  if (d.endsOn && d.endsOn < today) return "ended";
  return "running";
}

const toRule = (d: Discount): DiscountRule => ({ id: d.id, nameAr: d.nameAr, nameEn: d.nameEn, discountBp: d.discountBp, scope: scopeOf(d.scope), targetId: d.targetId, minQtyBase: d.minQtyBase, retailOnly: d.retailOnly });

/** Automatic discounts: the best running one goes on each sale line by itself. */
@Injectable()
export class DiscountsService {
  constructor(
    private readonly db: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The discounts running today, in the shop's time zone. */
  async running(tx: Tx = this.db): Promise<DiscountRule[]> {
    const today = localDay(new Date());
    const rows = await tx.discount.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } });
    return rows.filter((d) => statusOf(d, today) === "running").map(toRule);
  }

  async forTill(): Promise<RunningDiscountsDto> {
    const [rules, cats] = await Promise.all([this.running(), this.db.category.findMany({ where: { parentId: { not: null } }, select: { id: true, parentId: true } })]);
    return { rules, parents: Object.fromEntries(cats.map((c) => [c.id, c.parentId!])) };
  }

  /** The best running discount for each line (aligned with `lines`), on that price list. */
  async forLines(tx: Tx, lines: { pack: Pack & { item: Item }; qty: number }[], priceListId: string): Promise<(DiscountRule | null)[]> {
    const rules = await this.running(tx);
    if (!rules.length) return lines.map(() => null);
    const catIds = [...new Set(lines.map((l) => l.pack.item.categoryId).filter((c): c is string => !!c))];
    const parents = new Map((await tx.category.findMany({ where: { id: { in: catIds } }, select: { id: true, parentId: true } })).map((c) => [c.id, c.parentId]));
    return lines.map((l) => {
      const c = l.pack.item.categoryId;
      return bestDiscount({ itemId: l.pack.itemId, categoryIds: c ? [c, parents.get(c) ?? null] : [], qty: l.qty, qtyBase: l.pack.qtyBase }, rules, priceListId);
    });
  }

  async list(): Promise<DiscountDto[]> {
    const today = localDay(new Date());
    const rows = await this.db.discount.findMany({ orderBy: [{ active: "desc" }, { createdAt: "desc" }] });
    const catIds = rows.filter((d) => d.scope === "CATEGORY" && d.targetId).map((d) => d.targetId!);
    const itemIds = rows.filter((d) => d.scope === "ITEM" && d.targetId).map((d) => d.targetId!);
    const [cats, items, used] = await Promise.all([
      this.db.category.findMany({ where: { id: { in: catIds } }, select: { id: true, nameAr: true, nameEn: true } }),
      this.db.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, nameAr: true, nameEn: true, sizeAr: true, sizeEn: true } }),
      // what each discount took off: the line's discount share, on sales that were not voided
      this.db.$queryRaw<{ discountId: string; n: bigint; off: bigint }[]>`
        SELECT l."discountId", COUNT(*) AS n, SUM(ROUND(l."qty"::numeric * l."unitPrice" * l."discountBp" / 10000)) AS off
        FROM "SaleLine" l JOIN "Sale" s ON s."id" = l."saleId"
        WHERE l."discountId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "SaleVoid" v WHERE v."saleId" = s."id")
        GROUP BY l."discountId"`,
    ]);
    const name = new Map<string, { ar: string; en: string }>([
      ...cats.map((c) => [c.id, { ar: c.nameAr, en: c.nameEn }] as const),
      ...items.map((i) => [i.id, { ar: [i.nameAr, i.sizeAr].filter(Boolean).join(" · "), en: [i.nameEn, i.sizeEn].filter(Boolean).join(" · ") }] as const),
    ]);
    const use = new Map(used.map((u) => [u.discountId, u]));
    return rows.map((d) => ({
      ...toRule(d),
      startsOn: d.startsOn,
      endsOn: d.endsOn,
      active: d.active,
      status: statusOf(d, today),
      targetAr: d.targetId ? (name.get(d.targetId)?.ar ?? "") : "",
      targetEn: d.targetId ? (name.get(d.targetId)?.en ?? "") : "",
      actorName: d.actorName,
      updatedAt: d.updatedAt.toISOString(),
      usedLines: Number(use.get(d.id)?.n ?? 0),
      givenAway: Number(use.get(d.id)?.off ?? 0),
    }));
  }

  private async data(input: DiscountInput) {
    const targetId = input.scope === "all" ? null : input.targetId;
    if (input.scope === "category" && !(await this.db.category.findUnique({ where: { id: targetId! } }))) throw new AppError("validation_failed", { targetId: ["pick_target"] });
    if (input.scope === "item" && !(await this.db.item.findUnique({ where: { id: targetId! } }))) throw new AppError("validation_failed", { targetId: ["pick_target"] });
    return {
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      discountBp: input.discountBp,
      scope: SCOPE[input.scope],
      targetId,
      minQtyBase: input.minQtyBase,
      startsOn: input.startsOn ?? null,
      endsOn: input.endsOn ?? null,
      retailOnly: input.retailOnly,
      active: input.active,
    };
  }

  async create(input: DiscountInput): Promise<DiscountDto> {
    const actor = RequestContextStore.get().actor!;
    const data = await this.data(input);
    const id = await this.db.write(async (tx) => {
      const d = await tx.discount.create({ data: { ...data, actorName: actor.displayName } });
      await this.audit.record(tx, { action: "discount.create", entity: "discount", entityId: d.id, summary: `${d.nameEn} −${d.discountBp / 100}%`, after: input });
      return d.id;
    });
    return (await this.list()).find((d) => d.id === id)!;
  }

  async update(id: string, input: DiscountInput): Promise<DiscountDto> {
    const actor = RequestContextStore.get().actor!;
    const data = await this.data(input);
    await this.db.write(async (tx) => {
      const before = await tx.discount.findUnique({ where: { id } });
      if (!before) throw new AppError("not_found");
      await tx.discount.update({ where: { id }, data: { ...data, actorName: actor.displayName } });
      await this.audit.record(tx, { action: "discount.update", entity: "discount", entityId: id, summary: `${data.nameEn} −${data.discountBp / 100}%`, before, after: input });
    });
    return (await this.list()).find((d) => d.id === id)!;
  }
}
