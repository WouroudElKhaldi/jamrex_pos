import { Injectable } from "@nestjs/common";
import type { Prisma, PurchaseOrder, PurchaseOrderLine } from "@prisma/client";
import { withinLimit, type Page, type PurchaseOrderDto, type PurchaseOrderInput, type PurchaseOrdersQuery, type PurchaseOrderState } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { nextNumber } from "../../core/numbering";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { dayAfter, dayStart } from "../cash/cash.service";
import { SupplierLedger } from "./supplier.ledger";

type OrderRow = PurchaseOrder & { lines: PurchaseOrderLine[] };

/** a line's expected cost: packs × pack cost less its discount, milli-minor units */
const lineMilli = (l: { qtyPacks: number; packCostMilli: number; discountBp: number }) => l.qtyPacks * Math.round((l.packCostMilli * (10_000 - l.discountBp)) / 10_000);

/**
 * Purchase orders: what we ask a supplier for. Nothing moves until goods are received against an
 * approved order; then the receipt adds to stock and to what we owe, as any purchase does.
 */
@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly db: PrismaService,
    private readonly suppliers: SupplierLedger,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  private ctx() {
    const ctx = RequestContextStore.get();
    if (!ctx.branchId) throw new AppError("forbidden", { _: ["no_branch"] });
    return { branchId: ctx.branchId, actor: ctx.actor! };
  }

  private async grants() {
    const ctx = RequestContextStore.get();
    ctx.permissions ??= await this.access.effective(ctx.actor!.employeeId, ctx.branchId);
    return ctx.permissions;
  }

  /** Checks the supplier and packs; returns the lines to store and the expected total. */
  private async lines(tx: Tx, input: PurchaseOrderInput, branchId: string) {
    const supplier = await this.suppliers.supplier(tx, input.supplierId, branchId);
    if (!supplier.active) throw new AppError("validation_failed", { supplierId: ["supplier_inactive"] });
    const packs = new Map((await tx.pack.findMany({ where: { id: { in: input.lines.map((l) => l.packId) } }, include: { item: true } })).map((p) => [p.id, p]));
    const rows = input.lines.map((l) => {
      const p = packs.get(l.packId);
      if (!p || !p.active || !p.item.active) throw new AppError("validation_failed", { lines: ["unknown_pack"] });
      return { itemId: p.itemId, packId: p.id, qtyPacks: l.qtyPacks, qtyBase: p.qtyBase, packCostMilli: l.packCostMilli, discountBp: l.discountBp };
    });
    return { supplier, rows, total: Math.round(rows.reduce((s, l) => s + lineMilli(l), 0) / 1000) };
  }

  async create(input: PurchaseOrderInput): Promise<PurchaseOrderDto> {
    const { branchId, actor } = this.ctx();
    const id = await this.db.write(async (tx) => {
      const { supplier, rows, total } = await this.lines(tx, input, branchId);
      const number = await nextNumber(tx, "purchaseOrder", branchId);
      const po = await tx.purchaseOrder.create({ data: { branchId, number, supplierId: supplier.id, expectedOn: input.expectedOn ?? null, note: input.note, total, actorId: actor.employeeId, actorName: actor.displayName, lines: { create: rows } } });
      await this.audit.record(tx, { action: "po.create", entity: "purchaseOrder", entityId: po.id, summary: `PO #${number} to ${supplier.name}: ${total}`, after: input });
      return po.id;
    });
    return this.detail(id);
  }

  /** Only while it is a draft: once approved it is what the supplier was asked for. */
  async update(id: string, input: PurchaseOrderInput): Promise<PurchaseOrderDto> {
    const { branchId } = this.ctx();
    await this.db.write(async (tx) => {
      const po = await this.own(tx, id, branchId);
      if (po.status !== "DRAFT") throw new AppError("conflict", { _: ["po_not_draft"] });
      const { supplier, rows, total } = await this.lines(tx, input, branchId);
      await tx.purchaseOrderLine.deleteMany({ where: { orderId: id } });
      await tx.purchaseOrder.update({ where: { id }, data: { supplierId: supplier.id, expectedOn: input.expectedOn ?? null, note: input.note, total, lines: { create: rows } } });
      await this.audit.record(tx, { action: "po.update", entity: "purchaseOrder", entityId: id, summary: `PO #${po.number}: ${total}`, after: input });
    });
    return this.detail(id);
  }

  /** Approving needs po.approve, within its amount limit. */
  async approve(id: string): Promise<PurchaseOrderDto> {
    const { branchId, actor } = this.ctx();
    const g = await this.grants();
    await this.db.write(async (tx) => {
      const po = await this.own(tx, id, branchId);
      if (po.status !== "DRAFT") throw new AppError("conflict", { _: ["po_not_draft"] });
      if (!withinLimit(g["po.approve"], po.total)) throw new AppError("limit_exceeded");
      await tx.purchaseOrder.update({ where: { id }, data: { status: "APPROVED", approvedById: actor.employeeId, approvedByName: actor.displayName, approvedAt: new Date() } });
      await this.audit.record(tx, { action: "po.approve", entity: "purchaseOrder", entityId: id, summary: `PO #${po.number}: ${po.total}` });
    });
    return this.detail(id);
  }

  /** Cancel (nothing received yet) or close (stop waiting for the rest). */
  async finish(id: string, how: "cancel" | "close"): Promise<PurchaseOrderDto> {
    const { branchId, actor } = this.ctx();
    await this.db.write(async (tx) => {
      const po = await this.own(tx, id, branchId);
      if (po.status === "CANCELLED" || po.status === "CLOSED") throw new AppError("conflict", { _: ["po_finished"] });
      const received = await tx.goodsReceipt.count({ where: { purchaseOrderId: id } });
      if (how === "cancel" && received > 0) throw new AppError("conflict", { _: ["po_has_receipts"] });
      if (how === "close" && po.status === "DRAFT") throw new AppError("conflict", { _: ["po_not_approved"] });
      await tx.purchaseOrder.update({ where: { id }, data: { status: how === "cancel" ? "CANCELLED" : "CLOSED", closedById: actor.employeeId, closedByName: actor.displayName, closedAt: new Date() } });
      await this.audit.record(tx, { action: `po.${how}`, entity: "purchaseOrder", entityId: id, summary: `PO #${po.number}` });
    });
    return this.detail(id);
  }

  private async own(tx: Tx, id: string, branchId: string): Promise<PurchaseOrder> {
    const po = await tx.purchaseOrder.findFirst({ where: { id, branchId } });
    if (!po) throw new AppError("not_found");
    return po;
  }

  async detail(id: string): Promise<PurchaseOrderDto> {
    const { branchId } = this.ctx();
    const rows = await this.db.purchaseOrder.findMany({ where: { id, branchId }, include: { lines: true } });
    const [dto] = await this.toDtos(rows);
    if (!dto) throw new AppError("not_found");
    return dto;
  }

  async list(q: PurchaseOrdersQuery): Promise<Page<PurchaseOrderDto>> {
    const { branchId } = this.ctx();
    const where: Prisma.PurchaseOrderWhereInput = {
      branchId,
      ...(q.from || q.to ? { at: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } } : {}),
      ...(q.number ? { number: q.number } : {}),
      ...(q.supplierId ? { supplierId: q.supplierId } : {}),
      ...(q.actor ? { actorName: { contains: q.actor, mode: "insensitive" } } : {}),
      // partial and received are APPROVED orders, told apart by what arrived (filtered below)
      ...(q.state ? { status: q.state === "draft" ? "DRAFT" : q.state === "closed" ? "CLOSED" : q.state === "cancelled" ? "CANCELLED" : "APPROVED" } : {}),
    };
    if (q.state === "approved" || q.state === "partial" || q.state === "received") {
      const all = (await this.toDtos(await this.db.purchaseOrder.findMany({ where, orderBy: { number: "desc" }, include: { lines: true } }))).filter((o) => o.state === q.state);
      return { items: all.slice((q.page - 1) * q.limit, q.page * q.limit), nextCursor: null, total: all.length };
    }
    const [rows, total] = await Promise.all([this.db.purchaseOrder.findMany({ where, orderBy: { number: "desc" }, include: { lines: true }, skip: (q.page - 1) * q.limit, take: q.limit }), this.db.purchaseOrder.count({ where })]);
    return { items: await this.toDtos(rows), nextCursor: null, total };
  }

  private async toDtos(rows: OrderRow[]): Promise<PurchaseOrderDto[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [suppliers, receipts, packs] = await Promise.all([
      this.db.supplier.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.supplierId))] } }, select: { id: true, name: true } }),
      this.db.goodsReceipt.findMany({ where: { purchaseOrderId: { in: ids } }, include: { lines: true }, orderBy: { number: "asc" } }),
      this.db.pack.findMany({ where: { id: { in: rows.flatMap((r) => r.lines.map((l) => l.packId)) } }, include: { item: true } }),
    ]);
    const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
    const packOf = new Map(packs.map((p) => [p.id, p]));
    return rows.map((r) => {
      const mine = receipts.filter((g) => g.purchaseOrderId === r.id);
      const got = new Map<string, number>();
      for (const g of mine) for (const l of g.lines) got.set(l.packId, (got.get(l.packId) ?? 0) + l.qtyPacks);
      const lines = r.lines.map((l) => {
        const p = packOf.get(l.packId);
        const i = p?.item;
        const name = (ar: boolean) => (i ? [ar ? i.nameAr : i.nameEn, ar ? i.sizeAr : i.sizeEn, ar ? i.variantAr : i.variantEn].filter(Boolean).join(" · ") : "");
        return { id: l.id, itemId: l.itemId, nameAr: name(true), nameEn: name(false), code: i?.code ?? "", packId: l.packId, packAr: p?.nameAr ?? "", packEn: p?.nameEn ?? "", qtyPacks: l.qtyPacks, qtyBase: l.qtyBase, packCostMilli: l.packCostMilli, discountBp: l.discountBp, receivedPacks: got.get(l.packId) ?? 0 };
      });
      const anything = lines.some((l) => l.receivedPacks > 0);
      const all = lines.every((l) => l.receivedPacks >= l.qtyPacks);
      const state: PurchaseOrderState = r.status === "DRAFT" ? "draft" : r.status === "CANCELLED" ? "cancelled" : r.status === "CLOSED" ? (all ? "received" : "closed") : all ? "received" : anything ? "partial" : "approved";
      return {
        id: r.id,
        number: r.number,
        supplierId: r.supplierId,
        supplierName: supplierName.get(r.supplierId) ?? "",
        state,
        expectedOn: r.expectedOn,
        note: r.note,
        total: r.total,
        actorName: r.actorName,
        at: r.at.toISOString(),
        approvedByName: r.approvedByName,
        approvedAt: r.approvedAt?.toISOString() ?? null,
        closedByName: r.closedByName,
        closedAt: r.closedAt?.toISOString() ?? null,
        lines,
        receipts: mine.map((g) => ({ id: g.id, number: g.number, at: g.at.toISOString(), total: Math.round(g.lines.reduce((s, l) => s + l.qtyPacks * l.qtyBase * l.unitCostMilli, 0) / 1000) })),
      };
    });
  }
}
