import { Injectable } from "@nestjs/common";
import { Prisma, type Barcode, type Item, type Pack } from "@prisma/client";
import { listPrice, normalizeSearch, type ItemDto, type PackDto } from "@pos/shared";
import { AppError } from "../../core/http/app-error";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";

export const RETAIL_LIST = "retail";
export const WHOLESALE_LIST = "wholesale";

export type ItemRow = Item & { packs: (Pack & { barcodes: Barcode[] })[]; attributes: { valueId: string }[] };
export const itemInclude = { packs: { include: { barcodes: true }, orderBy: { qtyBase: "asc" as const } }, attributes: { select: { valueId: true } } };

/** A category and its sub-categories: asking for a category means everything under it. */
export async function categoryFamily(db: Pick<Tx, "category">, id: string): Promise<string[]> {
  const children = await db.category.findMany({ where: { parentId: id }, select: { id: true } });
  return [id, ...children.map((c) => c.id)];
}

/**
 * Read side of the catalogue: current prices and costs come from the newest rows of their
 * append-only histories, fetched in one query per kind (no per-row lookups).
 */
@Injectable()
export class CatalogueRepo {
  constructor(private readonly db: PrismaService) {}

  /** Newest price per pack on a list (null when the newest row clears it, absent when never set). */
  async currentPrices(packIds: string[], tx: Tx = this.db, list: string = RETAIL_LIST): Promise<Map<string, number | null>> {
    if (packIds.length === 0) return new Map();
    const rows = await tx.$queryRaw<{ packId: string; amount: number | null }[]>`
      SELECT DISTINCT ON ("packId") "packId", "amount"
      FROM "PriceChange"
      WHERE "priceListId" = ${list} AND "packId" IN (${Prisma.join(packIds)})
      ORDER BY "packId", "id" DESC`;
    return new Map(rows.map((r) => [r.packId, r.amount]));
  }

  /**
   * What packs sell for on a price list: retail is the pack's own price; any other list uses its own
   * price for the pack, else retail less the list's discount. An unknown or switched-off list is refused.
   */
  async listPrices(packIds: string[], listId: string, tx: Tx = this.db): Promise<Map<string, number | null>> {
    const retail = await this.currentPrices(packIds, tx);
    if (listId === RETAIL_LIST) return retail;
    const list = await tx.priceList.findUnique({ where: { id: listId } });
    if (!list || !list.active) throw new AppError("validation_failed", { priceList: ["unknown_price_list"] });
    if (list.isRetail) return retail;
    const own = await this.currentPrices(packIds, tx, listId);
    return new Map(packIds.map((id) => [id, listPrice(retail.get(id), own.get(id), list.discountBp)]));
  }

  async currentCosts(itemIds: string[], tx: Tx = this.db): Promise<Map<string, number>> {
    if (itemIds.length === 0) return new Map();
    const rows = await tx.$queryRaw<{ itemId: string; costMilli: number }[]>`
      SELECT DISTINCT ON ("itemId") "itemId", "costMilli"
      FROM "CostChange"
      WHERE "itemId" IN (${Prisma.join(itemIds)})
      ORDER BY "itemId", "id" DESC`;
    return new Map(rows.map((r) => [r.itemId, r.costMilli]));
  }

  async toDtos(items: ItemRow[], opts: { withCost: boolean }, tx: Tx = this.db): Promise<ItemDto[]> {
    const packIds = items.flatMap((i) => i.packs.map((p) => p.id));
    const prices = await this.currentPrices(packIds, tx);
    const wholesale = await this.currentPrices(packIds, tx, WHOLESALE_LIST);
    const costs = opts.withCost ? await this.currentCosts(items.map((i) => i.id), tx) : null;
    return items.map((i) => ({
      id: i.id,
      code: i.code,
      nameAr: i.nameAr,
      nameEn: i.nameEn,
      sizeAr: i.sizeAr,
      sizeEn: i.sizeEn,
      variantAr: i.variantAr,
      variantEn: i.variantEn,
      categoryId: i.categoryId,
      brandId: i.brandId,
      unitId: i.unitId,
      attributeValueIds: i.attributes.map((a) => a.valueId),
      imageUrl: i.imageUrl,
      active: i.active,
      trackStock: i.trackStock,
      lowStockLevel: i.lowStockLevel,
      bundleMode: i.bundleMode,
      namesLocked: i.namesLocked,
      packs: i.packs.map((p) => toPackDto(p, prices.get(p.id) ?? null, wholesale.get(p.id) ?? null)),
      ...(costs ? { costMilli: costs.get(i.id) ?? null } : {}),
    }));
  }
}

export function toPackDto(p: Pack & { barcodes: Barcode[] }, price: number | null, wholesalePrice: number | null = null): PackDto {
  return {
    id: p.id,
    kind: p.kind,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    qtyBase: p.qtyBase,
    active: p.active,
    barcodes: p.barcodes.map((b) => b.code).sort(),
    price,
    wholesalePrice,
  };
}

export function searchTextFor(i: { code: string; nameAr: string; nameEn: string; sizeAr: string; sizeEn: string; variantAr: string; variantEn: string }, barcodes: string[]): string {
  return normalizeSearch([i.nameAr, i.nameEn, i.sizeAr, i.sizeEn, i.variantAr, i.variantEn, i.code, ...barcodes].join(" "));
}
