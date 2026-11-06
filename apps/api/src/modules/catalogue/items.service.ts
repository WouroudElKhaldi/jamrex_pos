import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomInt } from "node:crypto";
import { normalizeSearch, type ItemDto, type CartonsInput, type ItemInputParsed, type ItemQuery, type Page, type PriceHistoryDto, type ScanResultDto } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { CatalogueRepo, RETAIL_LIST, WHOLESALE_LIST, categoryFamily, itemInclude, searchTextFor, type ItemRow } from "./catalogue.repo";

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O, 1/I: easy to read off a label

@Injectable()
export class ItemsService {
  constructor(
    private readonly db: PrismaService,
    private readonly repo: CatalogueRepo,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  private async can(key: "items.price" | "items.cost_edit" | "items.cost_view"): Promise<boolean> {
    const ctx = RequestContextStore.get();
    ctx.permissions ??= await this.access.effective(ctx.actor!.employeeId, ctx.branchId);
    return !!ctx.permissions[key];
  }

  async list(q: ItemQuery): Promise<Page<ItemDto>> {
    const tokens = q.q ? normalizeSearch(q.q).split(" ").filter(Boolean).slice(0, 8) : [];
    const where: Prisma.ItemWhereInput = {
      ...(q.active === "all" ? {} : { active: q.active === "true" }),
      ...(q.categoryId ? { categoryId: { in: await categoryFamily(this.db, q.categoryId) } } : {}),
      ...(tokens.length ? { AND: tokens.map((t) => ({ searchText: { contains: t } })) } : {}),
      ...(q.brandId ? { brandId: q.brandId } : {}),
      ...(q.unitId ? { unitId: q.unitId } : {}),
      ...(q.photo ? { imageUrl: q.photo === "yes" ? { not: null } : null } : {}),
      ...(q.priceMin !== undefined || q.priceMax !== undefined ? { id: { in: await this.pricedBetween(q.priceMin, q.priceMax) } } : {}),
    };
    if (q.page) {
      const [rows, total] = await Promise.all([
        this.db.item.findMany({ where, include: itemInclude, orderBy: [{ nameEn: "asc" }, { id: "asc" }], skip: (q.page - 1) * q.limit, take: q.limit }),
        this.db.item.count({ where }),
      ]);
      return { items: await this.repo.toDtos(rows, { withCost: await this.can("items.cost_view") }), nextCursor: null, total };
    }
    const rows = await this.db.item.findMany({
      where,
      include: itemInclude,
      orderBy: [{ nameEn: "asc" }, { id: "asc" }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, q.limit);
    return {
      items: await this.repo.toDtos(page, { withCost: await this.can("items.cost_view") }),
      nextCursor: rows.length > q.limit ? page[page.length - 1]!.id : null,
    };
  }

  /** Items whose single unit's current shelf price is in the range. Prices are a ledger: the newest row counts. */
  private async pricedBetween(min = 0, max = 2_000_000_000): Promise<string[]> {
    const rows = await this.db.$queryRaw<{ itemId: string }[]>`
      SELECT p."itemId" FROM "Pack" p
      JOIN LATERAL (SELECT c."amount" FROM "PriceChange" c WHERE c."packId" = p."id" AND c."priceListId" = ${RETAIL_LIST} ORDER BY c."id" DESC LIMIT 1) x ON true
      WHERE p."qtyBase" = 1 AND x."amount" BETWEEN ${min} AND ${max}`;
    return rows.map((r) => r.itemId);
  }

  async get(id: string): Promise<ItemDto> {
    const row = await this.db.item.findUnique({ where: { id }, include: itemInclude });
    if (!row) throw new AppError("not_found");
    return (await this.repo.toDtos([row], { withCost: await this.can("items.cost_view") }))[0]!;
  }

  /** A scanned code → the item and the exact pack (bottle or carton). Falls back to the item code → single. */
  async scan(code: string): Promise<ScanResultDto> {
    const bc = await this.db.barcode.findUnique({ where: { code }, include: { pack: { include: { item: { include: itemInclude } } } } });
    let item: ItemRow | null = bc?.pack.item ?? null;
    let packId = bc?.packId;
    if (!item) {
      item = await this.db.item.findUnique({ where: { code }, include: itemInclude });
      packId = item?.packs.find((p) => p.qtyBase === 1)?.id;
    }
    if (!item || !packId || !item.active) throw new AppError("not_found");
    const dto = (await this.repo.toDtos([item], { withCost: false }))[0]!;
    const pack = dto.packs.find((p) => p.id === packId);
    if (!pack || !pack.active) throw new AppError("not_found");
    return { item: dto, pack };
  }

  /** A pack by id → its item and current price (used to resume a held cart). */
  async byPack(packId: string): Promise<ScanResultDto> {
    const pack = await this.db.pack.findUnique({ where: { id: packId }, include: { item: { include: itemInclude } } });
    if (!pack || !pack.active || !pack.item.active) throw new AppError("not_found");
    const dto = (await this.repo.toDtos([pack.item], { withCost: false }))[0]!;
    return { item: dto, pack: dto.packs.find((p) => p.id === packId)! };
  }

  async priceHistory(itemId: string): Promise<PriceHistoryDto[]> {
    const rows = await this.db.priceChange.findMany({
      where: { pack: { itemId }, priceListId: RETAIL_LIST },
      orderBy: { id: "desc" },
      take: 100,
    });
    return rows.map((r) => ({
      id: r.id.toString(),
      packId: r.packId,
      amount: r.amount,
      actorName: r.actorName,
      source: r.source,
      reason: r.reason,
      at: r.at.toISOString(),
    }));
  }

  private async newCode(tx: Tx): Promise<string> {
    for (;;) {
      const code = "I" + Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
      if (!(await tx.item.findUnique({ where: { code } }))) return code;
    }
  }

  /** Price and cost edits need their own permissions; only *changes* are checked, so editing a name never needs them. */
  private async assertMoneyRights(input: ItemInputParsed, currentPrices: Map<string, number | null>, currentCost: number | null, currentWholesale: Map<string, number | null> = new Map()): Promise<void> {
    const priceChanged = input.packs.some(
      (p) => p.price !== (p.id ? (currentPrices.get(p.id) ?? null) : null) || p.wholesalePrice !== (p.id ? (currentWholesale.get(p.id) ?? null) : null),
    );
    if (priceChanged && !(await this.can("items.price"))) throw new AppError("forbidden", { packs: ["no_price_permission"] });
    if (input.costMilli !== null && input.costMilli !== currentCost && !(await this.can("items.cost_edit")))
      throw new AppError("forbidden", { costMilli: ["no_cost_permission"] });
  }

  private async assertBarcodesFree(tx: Tx, codes: string[], itemId?: string): Promise<void> {
    if (codes.length === 0) return;
    const taken = await tx.barcode.findMany({ where: { code: { in: codes }, ...(itemId ? { pack: { itemId: { not: itemId } } } : {}) } });
    if (taken.length) throw new AppError("conflict", { packs: [`barcode_taken:${taken[0]!.code}`] });
  }

  async create(input: ItemInputParsed): Promise<ItemDto> {
    await this.assertMoneyRights(input, new Map(), null);
    const actor = RequestContextStore.get().actor!;
    const id = await this.db.write(async (tx) => {
      await this.assertCategory(tx, input.categoryId);
      await this.assertDetails(tx, input);
      const barcodes = input.packs.flatMap((p) => p.barcodes);
      await this.assertBarcodesFree(tx, barcodes);
      const code = input.code || (await this.newCode(tx));
      const item = await tx.item.create({
        data: {
          code,
          nameAr: input.nameAr,
          nameEn: input.nameEn,
          sizeAr: input.sizeAr,
          sizeEn: input.sizeEn,
          variantAr: input.variantAr,
          variantEn: input.variantEn,
          categoryId: input.categoryId,
          brandId: input.brandId,
          unitId: input.unitId,
          attributes: { create: input.attributeValueIds.map((valueId) => ({ valueId })) },
          imageUrl: input.imageUrl,
          active: input.active,
          trackStock: input.trackStock,
          lowStockLevel: input.lowStockLevel,
          searchText: searchTextFor({ ...input, code }, barcodes),
        },
      });
      for (const p of input.packs) {
        const pack = await tx.pack.create({
          data: { itemId: item.id, kind: p.kind, nameAr: p.nameAr, nameEn: p.nameEn, qtyBase: p.qtyBase, active: p.active, barcodes: { create: p.barcodes.map((c) => ({ code: c })) } },
        });
        if (p.price !== null)
          await tx.priceChange.create({ data: { packId: pack.id, priceListId: RETAIL_LIST, amount: p.price, actorId: actor.employeeId, actorName: actor.displayName } });
        if (p.wholesalePrice !== null)
          await tx.priceChange.create({ data: { packId: pack.id, priceListId: WHOLESALE_LIST, amount: p.wholesalePrice, actorId: actor.employeeId, actorName: actor.displayName } });
      }
      if (input.costMilli !== null)
        await tx.costChange.create({ data: { itemId: item.id, costMilli: input.costMilli, actorId: actor.employeeId, actorName: actor.displayName } });
      await this.audit.record(tx, { action: "item.create", entity: "item", entityId: item.id, summary: `${item.code} ${item.nameEn}`, after: input });
      return item.id;
    });
    return this.get(id);
  }

  async update(id: string, input: ItemInputParsed): Promise<ItemDto> {
    const before = await this.db.item.findUnique({ where: { id }, include: itemInclude });
    if (!before) throw new AppError("not_found");
    const prices = await this.repo.currentPrices(before.packs.map((p) => p.id));
    const wholesale = await this.repo.currentPrices(before.packs.map((p) => p.id), undefined, WHOLESALE_LIST);
    const cost = (await this.repo.currentCosts([id])).get(id) ?? null;
    await this.assertMoneyRights(input, prices, cost, wholesale);
    const actor = RequestContextStore.get().actor!;

    await this.db.write(async (tx) => {
      await this.assertCategory(tx, input.categoryId);
      await this.assertDetails(tx, input);
      const barcodes = input.packs.flatMap((p) => p.barcodes);
      await this.assertBarcodesFree(tx, barcodes, id);
      const known = new Map(before.packs.map((p) => [p.id, p]));
      for (const p of input.packs) if (p.id && !known.has(p.id)) throw new AppError("validation_failed", { packs: ["unknown_pack"] });

      const namesChanged = (["nameAr", "nameEn", "sizeAr", "sizeEn", "variantAr", "variantEn"] as const).some((k) => before[k] !== input[k]);
      const code = input.code || before.code;
      await tx.item.update({
        where: { id },
        data: {
          code,
          nameAr: input.nameAr,
          nameEn: input.nameEn,
          sizeAr: input.sizeAr,
          sizeEn: input.sizeEn,
          variantAr: input.variantAr,
          variantEn: input.variantEn,
          categoryId: input.categoryId,
          brandId: input.brandId,
          unitId: input.unitId,
          attributes: { deleteMany: {}, create: input.attributeValueIds.map((valueId) => ({ valueId })) },
          imageUrl: input.imageUrl,
          active: input.active,
          trackStock: input.trackStock,
          lowStockLevel: input.lowStockLevel,
          searchText: searchTextFor({ ...input, code }, barcodes),
          // a name corrected here wins over the next import
          ...(namesChanged ? { namesLocked: true } : {}),
        },
      });

      // packs leaving the form are switched off, never deleted: sales and prices point at them
      const keep = new Set(input.packs.map((p) => p.id).filter(Boolean));
      for (const old of before.packs) if (!keep.has(old.id) && old.active) await tx.pack.update({ where: { id: old.id }, data: { active: false } });

      for (const p of input.packs) {
        const packId = p.id
          ? (await tx.pack.update({ where: { id: p.id }, data: { kind: p.kind, nameAr: p.nameAr, nameEn: p.nameEn, qtyBase: p.qtyBase, active: p.active } })).id
          : (await tx.pack.create({ data: { itemId: id, kind: p.kind, nameAr: p.nameAr, nameEn: p.nameEn, qtyBase: p.qtyBase, active: p.active } })).id;
        await tx.barcode.deleteMany({ where: { packId, code: { notIn: p.barcodes } } });
        for (const c of p.barcodes) await tx.barcode.upsert({ where: { code: c }, update: { packId }, create: { code: c, packId } });
        if (p.price !== (p.id ? (prices.get(p.id) ?? null) : null))
          await tx.priceChange.create({ data: { packId, priceListId: RETAIL_LIST, amount: p.price, actorId: actor.employeeId, actorName: actor.displayName } });
        if (p.wholesalePrice !== (p.id ? (wholesale.get(p.id) ?? null) : null))
          await tx.priceChange.create({ data: { packId, priceListId: WHOLESALE_LIST, amount: p.wholesalePrice, actorId: actor.employeeId, actorName: actor.displayName } });
      }
      if (input.costMilli !== null && input.costMilli !== cost)
        await tx.costChange.create({ data: { itemId: id, costMilli: input.costMilli, actorId: actor.employeeId, actorName: actor.displayName } });

      await this.audit.record(tx, {
        action: "item.update",
        entity: "item",
        entityId: id,
        summary: `${code} ${input.nameEn}`,
        before: { ...before, prices: Object.fromEntries(prices), wholesalePrices: Object.fromEntries(wholesale), costMilli: cost },
        after: input,
      });
    });
    return this.get(id);
  }

  /** Adds (or updates) one carton size on several items; returns how many were added and updated. */
  async addCartons(input: CartonsInput): Promise<{ added: number; updated: number }> {
    if ((input.price !== null || input.wholesalePrice !== null) && !(await this.can("items.price"))) throw new AppError("forbidden", { price: ["no_price_permission"] });
    const actor = RequestContextStore.get().actor!;
    return this.db.write(async (tx) => {
      const items = await tx.item.findMany({ where: { id: { in: input.itemIds } }, include: { packs: true } });
      if (items.length !== new Set(input.itemIds).size) throw new AppError("validation_failed", { itemIds: ["unknown_item"] });
      const packIds = items.flatMap((i) => i.packs.map((p) => p.id));
      const prices = await this.repo.currentPrices(packIds);
      const wholesale = await this.repo.currentPrices(packIds, undefined, WHOLESALE_LIST);
      let added = 0;
      let updated = 0;
      for (const item of items) {
        const old = item.packs.find((p) => p.qtyBase === input.qtyBase);
        const packId = old
          ? (await tx.pack.update({ where: { id: old.id }, data: { kind: "CARTON", nameAr: input.nameAr, nameEn: input.nameEn, active: true } })).id
          : (await tx.pack.create({ data: { itemId: item.id, kind: "CARTON", nameAr: input.nameAr, nameEn: input.nameEn, qtyBase: input.qtyBase } })).id;
        if (old) updated++;
        else added++;
        if (input.price !== null && input.price !== (old ? (prices.get(old.id) ?? null) : null))
          await tx.priceChange.create({ data: { packId, priceListId: RETAIL_LIST, amount: input.price, actorId: actor.employeeId, actorName: actor.displayName } });
        if (input.wholesalePrice !== null && input.wholesalePrice !== (old ? (wholesale.get(old.id) ?? null) : null))
          await tx.priceChange.create({ data: { packId, priceListId: WHOLESALE_LIST, amount: input.wholesalePrice, actorId: actor.employeeId, actorName: actor.displayName } });
      }
      await this.audit.record(tx, {
        action: "item.add_cartons",
        entity: "item",
        entityId: items[0]!.id,
        summary: `${input.nameEn} × ${input.qtyBase} on ${items.length} items`,
        after: input,
      });
      return { added, updated };
    });
  }

  private async assertDetails(tx: Tx, input: Pick<ItemInputParsed, "brandId" | "unitId" | "attributeValueIds">): Promise<void> {
    if (input.brandId && !(await tx.brand.findUnique({ where: { id: input.brandId } }))) throw new AppError("validation_failed", { brandId: ["unknown_brand"] });
    if (input.unitId && !(await tx.unit.findUnique({ where: { id: input.unitId } }))) throw new AppError("validation_failed", { unitId: ["unknown_unit"] });
    const ids = [...new Set(input.attributeValueIds)];
    if ((await tx.attributeValue.count({ where: { id: { in: ids } } })) !== ids.length) throw new AppError("validation_failed", { attributeValueIds: ["unknown_value"] });
  }

  private async assertCategory(tx: Tx, categoryId: string | null): Promise<void> {
    if (categoryId && !(await tx.category.findUnique({ where: { id: categoryId } })))
      throw new AppError("validation_failed", { categoryId: ["unknown_category"] });
  }
}
