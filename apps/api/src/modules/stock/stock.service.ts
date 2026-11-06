import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Item, Location, Pack, Prisma, StockForm } from "@prisma/client";
import {
  movingAverageCost,
  normalizeSearch,
  withinLimit,
  type AdjustInput,
  type CountLineInput,
  type CountsQuery,
  type ReceiptsQuery,
  type GoodsReceiptDto,
  type MovementsQuery,
  type MovementsPageDto,
  type OpenCartonInput,
  type Page,
  type ReceiveInput,
  type StockAlert,
  type StockValueDto,
  type StockCountDto,
  type StockItemRef,
  type StockLevelDto,
  type StockMoveDto,
  type StockQuery,
  type TransferInput,
} from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { nextNumber } from "../../core/numbering";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { PushService } from "../push/push.service";
import { CatalogueRepo, categoryFamily } from "../catalogue/catalogue.repo";
import { StockLedger } from "./stock.ledger";
import { SupplierLedger } from "../suppliers/supplier.ledger";
import { dayAfter, dayStart } from "../cash/cash.service";

type ItemWithPacks = Item & { packs: Pack[] };

const cartonOf = (i: ItemWithPacks): Pack | undefined =>
  i.packs.filter((p) => p.active && p.qtyBase > 1).sort((a, b) => b.qtyBase - a.qtyBase)[0];

const toRef = (i: ItemWithPacks): StockItemRef => {
  const carton = cartonOf(i);
  return {
    id: i.id,
    code: i.code,
    nameAr: i.nameAr,
    nameEn: i.nameEn,
    imageUrl: i.imageUrl,
    sizeAr: i.sizeAr,
    sizeEn: i.sizeEn,
    variantAr: i.variantAr,
    variantEn: i.variantEn,
    lowStockLevel: i.lowStockLevel,
    perCarton: carton?.qtyBase ?? null,
    cartonPackId: carton?.id ?? null,
  };
};

@Injectable()
export class StockService {
  constructor(
    private readonly db: PrismaService,
    private readonly ledger: StockLedger,
    private readonly catalogue: CatalogueRepo,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly push: PushService,
    private readonly suppliers: SupplierLedger,
  ) {}

  // ───────────── context helpers ─────────────

  private ctx() {
    const ctx = RequestContextStore.get();
    if (!ctx.branchId) throw new AppError("forbidden", { _: ["no_branch"] });
    return { ctx, branchId: ctx.branchId, actor: ctx.actor! };
  }

  private async grants() {
    const ctx = RequestContextStore.get();
    ctx.permissions ??= await this.access.effective(ctx.actor!.employeeId, ctx.branchId);
    return ctx.permissions;
  }

  private async branchLocations(tx: Tx, branchId: string): Promise<Location[]> {
    return tx.location.findMany({ where: { branchId, active: true }, orderBy: { kind: "asc" } });
  }

  /** The location must be active and belong to the branch the request acts in. */
  private async ownLocation(tx: Tx, locationId: string, branchId: string): Promise<Location> {
    const l = await tx.location.findUnique({ where: { id: locationId } });
    if (!l || !l.active || l.branchId !== branchId) throw new AppError("validation_failed", { locationId: ["unknown_location"] });
    return l;
  }

  private async item(tx: Tx, itemId: string): Promise<ItemWithPacks> {
    const i = await tx.item.findUnique({ where: { id: itemId }, include: { packs: true } });
    if (!i) throw new AppError("validation_failed", { itemId: ["unknown_item"] });
    return i;
  }

  /** Sealed stock only moves in whole cartons of a pack the item actually has. */
  private assertSealedQty(i: ItemWithPacks, form: StockForm, qtyBase: number): void {
    if (form !== "SEALED") return;
    const sizes = i.packs.filter((p) => p.qtyBase > 1).map((p) => p.qtyBase);
    if (!sizes.some((s) => Math.abs(qtyBase) % s === 0)) throw new AppError("validation_failed", { qtyBase: ["not_whole_cartons"] });
  }

  // ───────────── reading ─────────────

  async levels(q: StockQuery): Promise<Page<StockLevelDto>> {
    const { branchId } = this.ctx();
    const locations = await this.branchLocations(this.db, branchId);
    const locIds = q.locationId ? locations.filter((l) => l.id === q.locationId).map((l) => l.id) : locations.map((l) => l.id);
    const floor = locations.find((l) => l.isSalesDefault);
    const tokens = q.q ? normalizeSearch(q.q).split(" ").filter(Boolean).slice(0, 8) : [];

    // alert filters need every tracked item scored; plain browsing pages through items
    const where: Prisma.ItemWhereInput = {
      active: true,
      trackStock: true,
      ...(tokens.length ? { AND: tokens.map((t) => ({ searchText: { contains: t } })) } : {}),
      ...(q.categoryId ? { categoryId: { in: await categoryFamily(this.db, q.categoryId) } } : {}),
      ...(q.brandId ? { brandId: q.brandId } : {}),
    };
    const scored = !!q.alert || q.qtyMin !== undefined || q.qtyMax !== undefined;
    const paging = scored ? {} : q.page ? { skip: (q.page - 1) * q.limit, take: q.limit } : { take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}) };
    const items = await this.db.item.findMany({ where, include: { packs: true }, orderBy: [{ nameEn: "asc" }, { id: "asc" }], ...paging });

    const sums = await this.ledger.levels(this.db, items.map((i) => i.id), locIds);
    const rows: StockLevelDto[] = items.map((i) => {
      const at = locIds.map((locationId) => {
        const s = sums.filter((x) => x.itemId === i.id && x.locationId === locationId);
        return { locationId, sealed: s.find((x) => x.form === "SEALED")?.qty ?? 0, loose: s.find((x) => x.form === "LOOSE")?.qty ?? 0 };
      });
      const total = at.reduce((n, l) => n + l.sealed + l.loose, 0);
      const onFloor = floor ? at.find((l) => l.locationId === floor.id) : undefined;
      let alert: StockAlert | null = null;
      if (total <= 0) alert = "OUT";
      else if (floor && onFloor && onFloor.sealed + onFloor.loose <= 0) alert = "RESTOCK";
      else if (i.lowStockLevel !== null && total < i.lowStockLevel) alert = "LOW";
      return { item: toRef(i), locations: at, total, alert };
    });

    if (scored) {
      const filtered = rows.filter((r) => (!q.alert || r.alert === q.alert) && r.total >= (q.qtyMin ?? -Infinity) && r.total <= (q.qtyMax ?? Infinity));
      const start = ((q.page ?? 1) - 1) * q.limit;
      return { items: filtered.slice(start, start + q.limit), nextCursor: null, total: filtered.length };
    }
    if (q.page) return { items: rows, nextCursor: null, total: await this.db.item.count({ where }) };
    const page = rows.slice(0, q.limit);
    return { items: page, nextCursor: rows.length > q.limit ? page[page.length - 1]!.item.id : null };
  }

  async moves(itemId: string): Promise<StockMoveDto[]> {
    const { branchId } = this.ctx();
    const rows = await this.db.stockMove.findMany({ where: { itemId, branchId }, orderBy: { id: "desc" }, take: 200 });
    return rows.map((m) => ({
      id: m.id.toString(),
      at: m.at.toISOString(),
      locationId: m.locationId,
      form: m.form,
      qtyBase: m.qtyBase,
      kind: m.kind,
      reason: m.reason,
      note: m.note,
      refType: m.refType,
      refId: m.refId,
      actorName: m.actorName,
    }));
  }

  /** Movements of the branch, newest first, with item names: for the adjustments, transfers and damaged lists. */
  async movements(q: MovementsQuery): Promise<MovementsPageDto> {
    const { branchId } = this.ctx();
    const tokens = q.item ? normalizeSearch(q.item).split(" ").filter(Boolean).slice(0, 8) : [];
    const matching = tokens.length ? (await this.db.item.findMany({ where: { AND: tokens.map((t) => ({ searchText: { contains: t } })) }, select: { id: true } })).map((i) => i.id) : null;
    const where: Prisma.StockMoveWhereInput = {
      branchId,
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.reason ? { reason: q.reason } : {}),
      ...(q.itemId ? { itemId: q.itemId } : matching ? { itemId: { in: matching } } : {}),
      ...(q.locationId ? { locationId: q.locationId } : {}),
      ...(q.actor ? { actorName: { contains: q.actor, mode: "insensitive" } } : {}),
      ...(q.note ? { note: { contains: q.note, mode: "insensitive" } } : {}),
      ...(q.qtyMin !== undefined || q.qtyMax !== undefined ? { qtyBase: { gte: q.qtyMin, lte: q.qtyMax } } : {}),
      ...(q.from || q.to ? { at: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } } : {}),
    };
    const [rows, all] = await Promise.all([
      this.db.stockMove.findMany({ where, orderBy: { id: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.db.stockMove.findMany({ where, select: { qtyBase: true, unitCostMilli: true } }),
    ]);
    let unitsIn = 0, unitsOut = 0, lossMilli = 0;
    for (const m of all) {
      if (m.qtyBase > 0) unitsIn += m.qtyBase;
      else {
        unitsOut -= m.qtyBase;
        lossMilli += -m.qtyBase * (m.unitCostMilli ?? 0);
      }
    }
    const items = new Map(
      (await this.db.item.findMany({ where: { id: { in: [...new Set(rows.map((m) => m.itemId))] } }, select: { id: true, code: true, nameAr: true, nameEn: true, sizeAr: true, sizeEn: true, variantAr: true, variantEn: true } })).map((i) => [i.id, i]),
    );
    return {
      nextCursor: null,
      total: all.length,
      unitsIn,
      unitsOut,
      lossMilli,
      items: rows.map((m) => ({
      id: m.id.toString(),
      at: m.at.toISOString(),
      kind: m.kind,
      reason: m.reason,
      note: m.note,
      form: m.form,
      qtyBase: m.qtyBase,
      unitCostMilli: m.unitCostMilli,
      locationId: m.locationId,
      item: items.get(m.itemId) ?? { id: m.itemId, code: "", nameAr: "", nameEn: "", sizeAr: "", sizeEn: "", variantAr: "", variantEn: "" },
      groupId: m.groupId,
      refType: m.refType,
      refId: m.refId,
      actorName: m.actorName,
    })),
    };
  }

  /** Stock on hand × each item's current average cost, per location and in all. */
  async value(): Promise<StockValueDto> {
    const { branchId } = this.ctx();
    const rows = await this.db.stockMove.groupBy({ by: ["itemId", "locationId"], where: { branchId }, _sum: { qtyBase: true } });
    const held = rows.filter((r) => (r._sum.qtyBase ?? 0) > 0);
    const costs = await this.catalogue.currentCosts([...new Set(held.map((r) => r.itemId))]);
    const byLocation = new Map<string, { locationId: string; valueMilli: number; units: number }>();
    const missing = new Set<string>();
    let valueMilli = 0;
    let units = 0;
    for (const r of held) {
      const q = r._sum.qtyBase ?? 0;
      const c = costs.get(r.itemId);
      const loc = byLocation.get(r.locationId) ?? { locationId: r.locationId, valueMilli: 0, units: 0 };
      loc.units += q;
      units += q;
      if (c == null) missing.add(r.itemId);
      else {
        loc.valueMilli += q * c;
        valueMilli += q * c;
      }
      byLocation.set(r.locationId, loc);
    }
    return { valueMilli, units, missingCost: missing.size, byLocation: [...byLocation.values()].sort((a, b) => b.valueMilli - a.valueMilli) };
  }

  // ───────────── goods received ─────────────

  async receive(input: ReceiveInput): Promise<GoodsReceiptDto> {
    const { branchId, actor } = this.ctx();
    const id = await this.db.write(async (tx) => {
      // against a purchase order: it must be approved and still open, and the goods come from its supplier
      const po = input.purchaseOrderId ? await tx.purchaseOrder.findFirst({ where: { id: input.purchaseOrderId, branchId } }) : null;
      if (input.purchaseOrderId && !po) throw new AppError("validation_failed", { purchaseOrderId: ["unknown_po"] });
      if (po && po.status !== "APPROVED") throw new AppError("conflict", { purchaseOrderId: ["po_not_open"] });
      if (po && input.supplierId && input.supplierId !== po.supplierId) throw new AppError("validation_failed", { supplierId: ["not_po_supplier"] });
      const supplierId = po?.supplierId ?? input.supplierId;
      const supplier = supplierId ? await this.suppliers.supplier(tx, supplierId, branchId) : null;
      if (supplier && !supplier.active) throw new AppError("validation_failed", { supplierId: ["supplier_inactive"] });
      const number = await nextNumber(tx, "receipt", branchId);
      const receipt = await tx.goodsReceipt.create({
        data: { branchId, number, supplierId: supplier?.id ?? null, purchaseOrderId: po?.id ?? null, source: input.source || supplier?.name || "", reference: input.reference, note: input.note, actorId: actor.employeeId, actorName: actor.displayName },
      });

      // costs move per item as lines arrive, so two lines of the same item average correctly
      const runningCost = new Map<string, number | null>();
      const runningQty = new Map<string, number>();

      for (const line of input.lines) {
        const pack = await tx.pack.findUnique({ where: { id: line.packId }, include: { item: { include: { packs: true } } } });
        if (!pack || !pack.active || !pack.item.active) throw new AppError("validation_failed", { lines: ["unknown_pack"] });
        await this.ownLocation(tx, line.locationId, branchId);
        if (line.form === "SEALED" && pack.qtyBase === 1) throw new AppError("validation_failed", { lines: ["single_cannot_be_sealed"] });
        const qtyBase = line.qtyPacks * pack.qtyBase;
        // per-unit cost from the pack price, rounded to the nearest milli-cent
        const netPackMilli = Math.round((line.packCostMilli * (10_000 - line.discountBp)) / 10_000);
        const unitCostMilli = Math.round(netPackMilli / pack.qtyBase);

        const itemId = pack.itemId;
        if (!runningCost.has(itemId)) {
          runningCost.set(itemId, (await this.catalogue.currentCosts([itemId], tx)).get(itemId) ?? null);
          runningQty.set(itemId, await this.ledger.onHand(tx, { itemId }));
        }
        const newCost = movingAverageCost(runningQty.get(itemId)!, runningCost.get(itemId)!, qtyBase, unitCostMilli);
        runningCost.set(itemId, newCost);
        runningQty.set(itemId, runningQty.get(itemId)! + qtyBase);

        await tx.goodsReceiptLine.create({
          data: { receiptId: receipt.id, itemId, packId: pack.id, qtyPacks: line.qtyPacks, qtyBase: pack.qtyBase, locationId: line.locationId, form: line.form, unitCostMilli, discountBp: line.discountBp },
        });
        await this.ledger.post(tx, [
          { branchId, locationId: line.locationId, itemId, form: line.form, qtyBase, kind: "RECEIVE", unitCostMilli, refType: "receipt", refId: receipt.id },
        ]);
      }

      // one cost row per item whose average actually changed
      const before = await this.catalogue.currentCosts([...runningCost.keys()], tx);
      for (const [itemId, cost] of runningCost) {
        if (cost !== null && cost !== (before.get(itemId) ?? null))
          await tx.costChange.create({ data: { itemId, costMilli: cost, source: "receipt", reason: `receipt ${number}`, actorId: actor.employeeId, actorName: actor.displayName } });
      }

      // a purchase: what the delivery cost is now owed to the supplier (as paid per pack, to the cent)
      if (supplier) {
        const owed = Math.round(input.lines.reduce((s, l) => s + l.qtyPacks * Math.round((l.packCostMilli * (10_000 - l.discountBp)) / 10_000), 0) / 1000);
        if (owed > 0) await this.suppliers.post(tx, [{ branchId, supplierId: supplier.id, amount: owed, kind: "PURCHASE", refType: "receipt", refId: receipt.id, note: input.reference }]);
      }

      await this.audit.record(tx, { action: "stock.receive", entity: "receipt", entityId: receipt.id, summary: `Receipt #${number}: ${input.lines.length} line(s)${supplier ? ` from ${supplier.name}` : ""}`, after: input });
      return receipt.id;
    });
    return this.receipt(id);
  }

  /** One receipt of this branch. */
  async receiptHere(id: string): Promise<GoodsReceiptDto> {
    const { branchId } = this.ctx();
    if (!(await this.db.goodsReceipt.findFirst({ where: { id, branchId }, select: { id: true } }))) throw new AppError("not_found");
    return this.receipt(id);
  }

  async receipt(id: string, pays?: Map<string, GoodsReceiptDto["pay"]>): Promise<GoodsReceiptDto> {
    const r = await this.db.goodsReceipt.findUnique({ where: { id }, include: { lines: true } });
    if (!r) throw new AppError("not_found");
    const back = await this.db.purchaseReturnLine.groupBy({ by: ["receiptLineId"], where: { receiptLineId: { in: r.lines.map((l) => l.id) } }, _sum: { qtyPacks: true } });
    const returnedPacks = new Map(back.map((b) => [b.receiptLineId, b._sum.qtyPacks ?? 0]));
    const names = new Map((await this.db.item.findMany({ where: { id: { in: r.lines.map((l) => l.itemId) } }, select: { id: true, nameAr: true, nameEn: true, sizeAr: true, sizeEn: true, variantAr: true, variantEn: true } })).map((i) => [i.id, i]));
    const label = (id: string, ar: boolean) => { const i = names.get(id); return i ? [ar ? i.nameAr : i.nameEn, ar ? i.sizeAr : i.sizeEn, ar ? i.variantAr : i.variantEn].filter(Boolean).join(" · ") : ""; };
    return {
      id: r.id,
      number: r.number,
      supplierId: r.supplierId,
      source: r.source,
      reference: r.reference,
      note: r.note,
      actorName: r.actorName,
      at: r.at.toISOString(),
      lines: r.lines.map((l) => ({ id: l.id, returnedPacks: returnedPacks.get(l.id) ?? 0, itemId: l.itemId, nameAr: label(l.itemId, true), nameEn: label(l.itemId, false), packId: l.packId, qtyPacks: l.qtyPacks, qtyBase: l.qtyBase, locationId: l.locationId, form: l.form, unitCostMilli: l.unitCostMilli, discountBp: l.discountBp })),
      pay: r.supplierId ? ((pays ?? (await this.payStatus([{ id: r.id, supplierId: r.supplierId }]))).get(r.id) ?? null) : null,
      total: Math.round(r.lines.reduce((s, l) => s + l.qtyPacks * l.qtyBase * l.unitCostMilli, 0) / 1000),
      returned: Math.round(r.lines.reduce((s, l) => s + (returnedPacks.get(l.id) ?? 0) * l.qtyBase * l.unitCostMilli, 0) / 1000),
    };
  }

  async receipts(q: ReceiptsQuery): Promise<Page<GoodsReceiptDto>> {
    const { branchId } = this.ctx();
    const tokens = q.item ? normalizeSearch(q.item).split(" ").filter(Boolean).slice(0, 8) : [];
    const itemIds = tokens.length ? (await this.db.item.findMany({ where: { AND: tokens.map((t) => ({ searchText: { contains: t } })) }, select: { id: true } })).map((i) => i.id) : null;
    const where: Prisma.GoodsReceiptWhereInput = {
      branchId,
      ...(q.from || q.to ? { at: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } } : {}),
      ...(q.number ? { number: q.number } : {}),
      ...(q.source ? { source: { contains: q.source, mode: "insensitive" } } : {}),
      ...(q.reference ? { reference: { contains: q.reference, mode: "insensitive" } } : {}),
      ...(q.actor ? { actorName: { contains: q.actor, mode: "insensitive" } } : {}),
      ...(q.supplierId ? { supplierId: q.supplierId } : q.supplied ? { supplierId: q.supplied === "yes" ? { not: null } : null } : {}),
      AND: [...(itemIds ? [{ lines: { some: { itemId: { in: itemIds } } } }] : []), ...(q.locationId ? [{ lines: { some: { locationId: q.locationId } } }] : [])],
    };
    const [rows, total] = await Promise.all([
      this.db.goodsReceipt.findMany({ where, orderBy: { number: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit, select: { id: true } }),
      this.db.goodsReceipt.count({ where }),
    ]);
    const pays = await this.payStatus(await this.db.goodsReceipt.findMany({ where: { id: { in: rows.map((r) => r.id) } }, select: { id: true, supplierId: true } }));
    return { items: await Promise.all(rows.map((r) => this.receipt(r.id, pays))), nextCursor: null, total };
  }

  /** Paid, part paid or unpaid for each purchase, with its due date from the supplier's terms. */
  private async payStatus(receipts: { id: string; supplierId: string | null }[]): Promise<Map<string, GoodsReceiptDto["pay"]>> {
    const out = new Map<string, GoodsReceiptDto["pay"]>();
    const supplierIds = [...new Set(receipts.flatMap((r) => (r.supplierId ? [r.supplierId] : [])))];
    const terms = new Map((await this.db.supplier.findMany({ where: { id: { in: supplierIds } }, select: { id: true, paymentTermsDays: true } })).map((s) => [s.id, s.paymentTermsDays]));
    for (const sid of supplierIds) {
      for (const d of await this.suppliers.open(this.db, sid)) {
        if (d.refType !== "receipt" || !d.refId) continue;
        const dueAt = new Date(d.at.getTime() + (terms.get(sid) ?? 0) * 86_400_000);
        out.set(d.refId, { owed: d.amount, left: d.left, status: d.left === 0 ? "PAID" : d.left < d.amount ? "PARTIAL" : "UNPAID", dueAt: dueAt.toISOString(), overdue: d.left > 0 && dueAt.getTime() < Date.now() });
      }
    }
    return out;
  }

  // ───────────── adjustments, transfers, cartons ─────────────

  async adjust(input: AdjustInput): Promise<void> {
    const { branchId } = this.ctx();
    if (!withinLimit((await this.grants())["stock.adjust"], Math.abs(input.qtyBase))) throw new AppError("limit_exceeded");
    await this.db.write(async (tx) => {
      await this.ownLocation(tx, input.locationId, branchId);
      const i = await this.item(tx, input.itemId);
      this.assertSealedQty(i, input.form, input.qtyBase);
      const cost = (await this.catalogue.currentCosts([i.id], tx)).get(i.id) ?? null;
      await this.ledger.post(tx, [
        { branchId, locationId: input.locationId, itemId: i.id, form: input.form, qtyBase: input.qtyBase, kind: "ADJUST", unitCostMilli: cost, reason: input.reason, note: input.note },
      ]);
      await this.audit.record(tx, { action: "stock.adjust", entity: "item", entityId: i.id, summary: `${i.nameEn}: ${input.qtyBase > 0 ? "+" : ""}${input.qtyBase} (${input.reason})`, after: input });
    });
  }

  /** Between two locations of this branch, or to another branch's location. Location changes; total doesn't. */
  async transfer(input: TransferInput): Promise<void> {
    const { branchId, actor } = this.ctx();
    const load = await this.db.write(async (tx) => {
      await this.ownLocation(tx, input.fromLocationId, branchId);
      const to = await tx.location.findUnique({ where: { id: input.toLocationId } });
      if (!to || !to.active) throw new AppError("validation_failed", { toLocationId: ["unknown_location"] });
      const i = await this.item(tx, input.itemId);
      this.assertSealedQty(i, input.form, input.qtyBase);
      const cost = (await this.catalogue.currentCosts([i.id], tx)).get(i.id) ?? null;
      const groupId = randomUUID();
      await this.ledger.post(tx, [
        { branchId, locationId: input.fromLocationId, itemId: i.id, form: input.form, qtyBase: -input.qtyBase, kind: "TRANSFER", unitCostMilli: cost, note: input.note, groupId },
        { branchId: to.branchId, locationId: to.id, itemId: i.id, form: input.form, qtyBase: input.qtyBase, kind: "TRANSFER", unitCostMilli: cost, note: input.note, groupId },
      ]);
      await this.audit.record(tx, { action: "stock.transfer", entity: "item", entityId: i.id, summary: `${i.nameEn}: ${input.qtyBase} → ${to.nameEn}`, after: input });
      return to.kind === "VAN" && to.employeeId && to.employeeId !== actor.employeeId ? { rep: to.employeeId, item: i.nameAr } : null;
    });
    if (load) this.push.toEmployee(load.rep, { kind: "van_loaded", item: load.item, qty: input.qtyBase });
  }

  /** N sealed cartons become N × size loose units in the same place. Form changes; total doesn't. */
  async openCarton(input: OpenCartonInput): Promise<void> {
    const { branchId } = this.ctx();
    await this.db.write(async (tx) => {
      await this.ownLocation(tx, input.locationId, branchId);
      const pack = await tx.pack.findUnique({ where: { id: input.packId }, include: { item: true } });
      if (!pack || pack.qtyBase <= 1) throw new AppError("validation_failed", { packId: ["not_a_carton"] });
      const qty = input.cartons * pack.qtyBase;
      const groupId = randomUUID();
      await this.ledger.post(tx, [
        { branchId, locationId: input.locationId, itemId: pack.itemId, form: "SEALED", qtyBase: -qty, kind: "REPACK", groupId },
        { branchId, locationId: input.locationId, itemId: pack.itemId, form: "LOOSE", qtyBase: qty, kind: "REPACK", groupId },
      ]);
      await this.audit.record(tx, { action: "stock.open_carton", entity: "item", entityId: pack.itemId, summary: `${pack.item.nameEn}: ${input.cartons} × ${pack.qtyBase} opened` });
    });
  }

  // ───────────── stocktake ─────────────

  private async countDto(id: string): Promise<StockCountDto> {
    const c = await this.db.stockCount.findUnique({ where: { id }, include: { lines: { orderBy: { at: "desc" } } } });
    if (!c) throw new AppError("not_found");
    const items = new Map(
      (await this.db.item.findMany({ where: { id: { in: c.lines.map((l) => l.itemId) } }, select: { id: true, nameAr: true, nameEn: true, sizeAr: true, sizeEn: true, variantAr: true, variantEn: true } })).map((i) => [i.id, i]),
    );
    return {
      id: c.id,
      locationId: c.locationId,
      status: c.status,
      note: c.note,
      startedBy: c.startedBy,
      startedAt: c.startedAt.toISOString(),
      approvedBy: c.approvedBy,
      approvedAt: c.approvedAt?.toISOString() ?? null,
      lines: c.lines.map((l) => {
        const i = items.get(l.itemId);
        return {
          itemId: l.itemId,
          item: { nameAr: i?.nameAr ?? "", nameEn: i?.nameEn ?? "", sizeAr: i?.sizeAr ?? "", sizeEn: i?.sizeEn ?? "", variantAr: i?.variantAr ?? "", variantEn: i?.variantEn ?? "" },
          form: l.form,
          counted: l.counted,
          expected: l.expected,
          countedBy: l.countedBy,
        };
      }),
    };
  }

  async counts(q: CountsQuery): Promise<Page<StockCountDto>> {
    const { branchId } = this.ctx();
    const where: Prisma.StockCountWhereInput = {
      branchId,
      ...(q.from || q.to ? { startedAt: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.locationId ? { locationId: q.locationId } : {}),
      ...(q.actor ? { OR: [{ startedBy: { contains: q.actor, mode: "insensitive" } }, { approvedBy: { contains: q.actor, mode: "insensitive" } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.stockCount.findMany({ where, orderBy: { startedAt: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit, select: { id: true } }),
      this.db.stockCount.count({ where }),
    ]);
    return { items: await Promise.all(rows.map((r) => this.countDto(r.id))), nextCursor: null, total };
  }

  async startCount(locationId: string, note: string): Promise<StockCountDto> {
    const { branchId, actor } = this.ctx();
    const id = await this.db.write(async (tx) => {
      await this.ownLocation(tx, locationId, branchId);
      if (await tx.stockCount.findFirst({ where: { locationId, status: "OPEN" } })) throw new AppError("conflict", { locationId: ["count_already_open"] });
      const c = await tx.stockCount.create({ data: { branchId, locationId, note, startedById: actor.employeeId, startedBy: actor.displayName } });
      await this.audit.record(tx, { action: "stock.count_start", entity: "stock_count", entityId: c.id });
      return c.id;
    });
    return this.countDto(id);
  }

  async countLine(countId: string, input: CountLineInput): Promise<StockCountDto> {
    const { branchId, actor } = this.ctx();
    await this.db.write(async (tx) => {
      const c = await tx.stockCount.findUnique({ where: { id: countId } });
      if (!c || c.branchId !== branchId) throw new AppError("not_found");
      if (c.status !== "OPEN") throw new AppError("conflict", { _: ["count_closed"] });
      const i = await this.item(tx, input.itemId);
      if (input.counted > 0) this.assertSealedQty(i, input.form, input.counted);
      const expected = await this.ledger.onHand(tx, { itemId: i.id, locationId: c.locationId, form: input.form });
      await tx.stockCountLine.upsert({
        where: { countId_itemId_form: { countId, itemId: i.id, form: input.form } },
        update: { counted: input.counted, expected, countedBy: actor.displayName, at: new Date() },
        create: { countId, itemId: i.id, form: input.form, counted: input.counted, expected, countedBy: actor.displayName },
      });
    });
    return this.countDto(countId);
  }

  /**
   * Approving writes one ADJUST move per counted line, for the difference between what was
   * counted and what the ledger holds *now* (sales may have happened while counting).
   * Items not counted are left alone: a partial count is allowed.
   */
  async approveCount(countId: string): Promise<StockCountDto> {
    const { branchId, actor } = this.ctx();
    await this.db.write(async (tx) => {
      const c = await tx.stockCount.findUnique({ where: { id: countId }, include: { lines: true } });
      if (!c || c.branchId !== branchId) throw new AppError("not_found");
      if (c.status !== "OPEN") throw new AppError("conflict", { _: ["count_closed"] });
      const costs = await this.catalogue.currentCosts(c.lines.map((l) => l.itemId), tx);
      const moves = [];
      for (const l of c.lines) {
        const now = await this.ledger.onHand(tx, { itemId: l.itemId, locationId: c.locationId, form: l.form });
        const diff = l.counted - now;
        if (diff !== 0)
          moves.push({ branchId, locationId: c.locationId, itemId: l.itemId, form: l.form, qtyBase: diff, kind: "ADJUST" as const, unitCostMilli: costs.get(l.itemId) ?? null, reason: "count", refType: "count", refId: c.id });
      }
      if (moves.length) await this.ledger.post(tx, moves, { allowNegative: true });
      await tx.stockCount.update({ where: { id: countId }, data: { status: "APPROVED", approvedById: actor.employeeId, approvedBy: actor.displayName, approvedAt: new Date() } });
      await this.audit.record(tx, { action: "stock.count_approve", entity: "stock_count", entityId: c.id, summary: `${c.lines.length} line(s), ${moves.length} correction(s)` });
    });
    return this.countDto(countId);
  }

  async cancelCount(countId: string): Promise<StockCountDto> {
    const { branchId } = this.ctx();
    await this.db.write(async (tx) => {
      const c = await tx.stockCount.findUnique({ where: { id: countId } });
      if (!c || c.branchId !== branchId) throw new AppError("not_found");
      if (c.status !== "OPEN") throw new AppError("conflict", { _: ["count_closed"] });
      await tx.stockCount.update({ where: { id: countId }, data: { status: "CANCELLED" } });
      await this.audit.record(tx, { action: "stock.count_cancel", entity: "stock_count", entityId: c.id });
    });
    return this.countDto(countId);
  }
}
