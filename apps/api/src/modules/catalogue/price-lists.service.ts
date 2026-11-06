import { Injectable } from "@nestjs/common";
import { listPrice, type ListPriceInput, type PriceListDto, type PriceListInput, type PriceListRowDto, type PriceRulesDto } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { CatalogueRepo, RETAIL_LIST, WHOLESALE_LIST } from "./catalogue.repo";

/**
 * Price lists: retail (the item's own price), wholesale and any the shop adds. A pack's price on a
 * list is its own price there when it has one, else retail less the list's discount.
 */
@Injectable()
export class PriceListsService {
  constructor(
    private readonly db: PrismaService,
    private readonly repo: CatalogueRepo,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  private actor() {
    return RequestContextStore.get().actor!;
  }

  private async can(key: "items.cost_view"): Promise<boolean> {
    const ctx = RequestContextStore.get();
    ctx.permissions ??= await this.access.effective(ctx.actor!.employeeId, ctx.branchId);
    return !!ctx.permissions[key];
  }

  async list(): Promise<PriceListDto[]> {
    const [lists, own, customers] = await Promise.all([
      this.db.priceList.findMany({ orderBy: [{ isRetail: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }] }),
      // packs whose newest row on the list is a price (not a cleared one)
      this.db.$queryRaw<{ priceListId: string; n: bigint }[]>`
        SELECT "priceListId", COUNT(*) AS n FROM (
          SELECT DISTINCT ON ("priceListId", "packId") "priceListId", "amount" FROM "PriceChange" ORDER BY "priceListId", "packId", "id" DESC
        ) x WHERE "amount" IS NOT NULL GROUP BY "priceListId"`,
      this.db.customer.groupBy({ by: ["priceListId"], where: { priceListId: { not: null } }, _count: true }),
    ]);
    const ownBy = new Map(own.map((r) => [r.priceListId, Number(r.n)]));
    const custBy = new Map(customers.map((r) => [r.priceListId, r._count]));
    return lists.map((l) => ({ id: l.id, nameAr: l.nameAr, nameEn: l.nameEn, isRetail: l.isRetail, discountBp: l.discountBp, sortOrder: l.sortOrder, active: l.active, ownPrices: l.isRetail ? 0 : (ownBy.get(l.id) ?? 0), customers: custBy.get(l.id) ?? 0 }));
  }

  /** For the till: every active list but retail, with its own prices (wholesale's already ride on each pack). */
  async rules(): Promise<PriceRulesDto[]> {
    const lists = await this.db.priceList.findMany({ where: { active: true, isRetail: false } });
    const out: PriceRulesDto[] = [];
    for (const l of lists) {
      const prices: Record<string, number> = {};
      if (l.id !== WHOLESALE_LIST) {
        const rows = await this.db.$queryRaw<{ packId: string; amount: number | null }[]>`
          SELECT DISTINCT ON ("packId") "packId", "amount" FROM "PriceChange" WHERE "priceListId" = ${l.id} ORDER BY "packId", "id" DESC`;
        for (const r of rows) if (r.amount != null) prices[r.packId] = r.amount;
      }
      out.push({ id: l.id, discountBp: l.discountBp, prices });
    }
    return out;
  }

  async create(input: PriceListInput): Promise<PriceListDto> {
    const actor = this.actor();
    const id = await this.db.write(async (tx) => {
      const l = await tx.priceList.create({ data: { ...input, isRetail: false } });
      await this.audit.record(tx, { action: "price_list.create", entity: "priceList", entityId: l.id, summary: `${l.nameEn} (−${input.discountBp / 100}%) by ${actor.displayName}`, after: input });
      return l.id;
    });
    return (await this.list()).find((l) => l.id === id)!;
  }

  /** Retail is the items' own prices: it can be renamed, not given a discount or switched off. */
  async update(id: string, input: PriceListInput): Promise<PriceListDto> {
    await this.db.write(async (tx) => {
      const before = await tx.priceList.findUnique({ where: { id } });
      if (!before) throw new AppError("not_found");
      const data = before.isRetail ? { nameAr: input.nameAr, nameEn: input.nameEn } : input;
      await tx.priceList.update({ where: { id }, data });
      await this.audit.record(tx, { action: "price_list.update", entity: "priceList", entityId: id, summary: input.nameEn, before, after: data });
    });
    return (await this.list()).find((l) => l.id === id)!;
  }

  /** Every active pack with its retail price, its own price on the list and what it sells for there. */
  async rows(id: string): Promise<PriceListRowDto[]> {
    const list = await this.db.priceList.findUnique({ where: { id } });
    if (!list) throw new AppError("not_found");
    const packs = await this.db.pack.findMany({ where: { active: true, item: { active: true } }, include: { item: true }, orderBy: [{ item: { nameAr: "asc" } }, { qtyBase: "asc" }] });
    const ids = packs.map((p) => p.id);
    const [retail, own, costs] = await Promise.all([
      this.repo.currentPrices(ids),
      list.isRetail ? Promise.resolve(new Map<string, number | null>()) : this.repo.currentPrices(ids, undefined, id),
      (await this.can("items.cost_view")) ? this.repo.currentCosts([...new Set(packs.map((p) => p.itemId))]) : Promise.resolve(null),
    ]);
    return packs.map((p) => {
      const i = p.item;
      const r = retail.get(p.id) ?? null;
      const o = list.isRetail ? null : (own.get(p.id) ?? null);
      const c = costs?.get(i.id);
      return {
        packId: p.id,
        itemId: i.id,
        code: i.code,
        nameAr: [i.nameAr, i.sizeAr, i.variantAr].filter(Boolean).join(" · "),
        nameEn: [i.nameEn, i.sizeEn, i.variantEn].filter(Boolean).join(" · "),
        packAr: p.nameAr,
        packEn: p.nameEn,
        qtyBase: p.qtyBase,
        categoryId: i.categoryId,
        retail: r,
        own: o,
        price: list.isRetail ? r : listPrice(r, o, list.discountBp),
        costMilli: c == null ? null : c * p.qtyBase,
      };
    });
  }

  /** A pack's own price on a list (not retail: that's the item's price), or null to clear it. */
  async setPrice(id: string, input: ListPriceInput): Promise<PriceListRowDto> {
    const actor = this.actor();
    await this.db.write(async (tx) => {
      const list = await tx.priceList.findUnique({ where: { id } });
      if (!list) throw new AppError("not_found");
      if (list.isRetail || id === RETAIL_LIST) throw new AppError("conflict", { _: ["retail_is_item_price"] });
      const pack = await tx.pack.findUnique({ where: { id: input.packId }, include: { item: true } });
      if (!pack) throw new AppError("validation_failed", { packId: ["unknown_pack"] });
      await tx.priceChange.create({ data: { packId: pack.id, priceListId: id, amount: input.amount, actorId: actor.employeeId, actorName: actor.displayName } });
      await this.audit.record(tx, { action: "price_list.price", entity: "priceList", entityId: id, summary: `${list.nameEn}: ${pack.item.nameEn} ${pack.nameEn} = ${input.amount ?? "rule"}` });
    });
    return (await this.rows(id)).find((r) => r.packId === input.packId)!;
  }
}
