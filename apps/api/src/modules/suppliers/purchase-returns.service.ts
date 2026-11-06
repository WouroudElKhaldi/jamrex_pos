import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { Page, PurchaseReturnDto, PurchaseReturnInput, PurchaseReturnsQuery } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { nextNumber } from "../../core/numbering";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { StockLedger } from "../stock/stock.ledger";
import { dayAfter, dayStart } from "../cash/cash.service";
import { SupplierLedger } from "./supplier.ledger";

/**
 * Goods from a purchase sent back to its supplier. Each line takes whole packs off what is left
 * of a received line, out of the place it was received into, at the cost it was bought at;
 * the total comes off what we owe the supplier (a RETURN on their statement).
 */
@Injectable()
export class PurchaseReturnsService {
  constructor(
    private readonly db: PrismaService,
    private readonly stock: StockLedger,
    private readonly suppliers: SupplierLedger,
    private readonly audit: AuditService,
  ) {}

  private ctx() {
    const ctx = RequestContextStore.get();
    if (!ctx.branchId) throw new AppError("forbidden", { _: ["no_branch"] });
    return { branchId: ctx.branchId, actor: ctx.actor! };
  }

  async create(input: PurchaseReturnInput): Promise<PurchaseReturnDto> {
    const { branchId, actor } = this.ctx();
    const id = await this.db.write(async (tx) => {
      const receipt = await tx.goodsReceipt.findFirst({ where: { id: input.receiptId, branchId }, include: { lines: true } });
      if (!receipt) throw new AppError("not_found");
      if (!receipt.supplierId) throw new AppError("validation_failed", { receiptId: ["not_a_purchase"] });
      const supplier = await this.suppliers.supplier(tx, receipt.supplierId, branchId, "receiptId");

      // what each received line still has to give back
      const returned = await tx.purchaseReturnLine.groupBy({ by: ["receiptLineId"], where: { receiptLineId: { in: receipt.lines.map((l) => l.id) } }, _sum: { qtyPacks: true } });
      const already = new Map(returned.map((r) => [r.receiptLineId, r._sum.qtyPacks ?? 0]));

      const number = await nextNumber(tx, "purchaseReturn", branchId);
      const lines = input.lines.map((l) => {
        const got = receipt.lines.find((r) => r.id === l.receiptLineId);
        if (!got) throw new AppError("validation_failed", { lines: ["unknown_line"] });
        if (l.qtyPacks > got.qtyPacks - (already.get(got.id) ?? 0)) throw new AppError("validation_failed", { lines: ["more_than_received"] });
        return { got, qtyPacks: l.qtyPacks };
      });
      const total = Math.round(lines.reduce((s, { got, qtyPacks }) => s + qtyPacks * got.qtyBase * got.unitCostMilli, 0) / 1000);

      const ret = await tx.purchaseReturn.create({
        data: { branchId, number, supplierId: supplier.id, receiptId: receipt.id, reason: input.reason, reference: input.reference, note: input.note, total, actorId: actor.employeeId, actorName: actor.displayName },
      });
      await tx.purchaseReturnLine.createMany({
        data: lines.map(({ got, qtyPacks }) => ({ returnId: ret.id, receiptLineId: got.id, itemId: got.itemId, packId: got.packId, qtyPacks, qtyBase: got.qtyBase, locationId: got.locationId, form: got.form, unitCostMilli: got.unitCostMilli })),
      });
      // refused here if the place no longer holds that much
      await this.stock.post(
        tx,
        lines.map(({ got, qtyPacks }) => ({ branchId, locationId: got.locationId, itemId: got.itemId, form: got.form, qtyBase: -qtyPacks * got.qtyBase, kind: "SUPPLIER_RETURN" as const, unitCostMilli: got.unitCostMilli, reason: input.reason, note: input.note, refType: "purchaseReturn", refId: ret.id })),
      );
      if (total > 0) await this.suppliers.post(tx, [{ branchId, supplierId: supplier.id, amount: -total, kind: "RETURN", refType: "purchaseReturn", refId: ret.id, note: input.reference }]);
      await this.audit.record(tx, { action: "supplier.return", entity: "purchaseReturn", entityId: ret.id, summary: `Return #${number} to ${supplier.name}: ${lines.length} line(s), ${total}`, after: input });
      return ret.id;
    });
    return this.detail(id);
  }

  async detail(id: string): Promise<PurchaseReturnDto> {
    const { branchId } = this.ctx();
    const [dto] = await this.toDtos({ id, branchId });
    if (!dto) throw new AppError("not_found");
    return dto;
  }

  async list(q: PurchaseReturnsQuery): Promise<Page<PurchaseReturnDto>> {
    const { branchId } = this.ctx();
    const where: Prisma.PurchaseReturnWhereInput = {
      branchId,
      ...(q.from || q.to ? { at: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } } : {}),
      ...(q.number ? { number: q.number } : {}),
      ...(q.supplierId ? { supplierId: q.supplierId } : {}),
      ...(q.receiptId ? { receiptId: q.receiptId } : {}),
      ...(q.reason ? { reason: q.reason } : {}),
      ...(q.reference ? { reference: { contains: q.reference, mode: "insensitive" } } : {}),
      ...(q.actor ? { actorName: { contains: q.actor, mode: "insensitive" } } : {}),
    };
    const [items, total] = await Promise.all([this.toDtos(where, { skip: (q.page - 1) * q.limit, take: q.limit }), this.db.purchaseReturn.count({ where })]);
    return { items, nextCursor: null, total };
  }

  private async toDtos(where: Prisma.PurchaseReturnWhereInput, page: { skip?: number; take?: number } = {}): Promise<PurchaseReturnDto[]> {
    const rows = await this.db.purchaseReturn.findMany({ where, orderBy: { number: "desc" }, include: { lines: true }, ...page });
    if (rows.length === 0) return [];
    const [suppliers, receipts, items] = await Promise.all([
      this.db.supplier.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.supplierId))] } }, select: { id: true, name: true } }),
      this.db.goodsReceipt.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.receiptId))] } }, select: { id: true, number: true } }),
      this.db.item.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => r.lines.map((l) => l.itemId)))] } }, select: { id: true, nameAr: true, nameEn: true, sizeAr: true, sizeEn: true, variantAr: true, variantEn: true } }),
    ]);
    const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
    const receiptNo = new Map(receipts.map((r) => [r.id, r.number]));
    const itemOf = new Map(items.map((i) => [i.id, i]));
    const label = (id: string, ar: boolean) => {
      const i = itemOf.get(id);
      return i ? [ar ? i.nameAr : i.nameEn, ar ? i.sizeAr : i.sizeEn, ar ? i.variantAr : i.variantEn].filter(Boolean).join(" · ") : "";
    };
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      supplierId: r.supplierId,
      supplierName: supplierName.get(r.supplierId) ?? "",
      receiptId: r.receiptId,
      receiptNumber: receiptNo.get(r.receiptId) ?? 0,
      reason: r.reason as PurchaseReturnDto["reason"],
      reference: r.reference,
      note: r.note,
      total: r.total,
      actorName: r.actorName,
      at: r.at.toISOString(),
      lines: r.lines.map((l) => ({ itemId: l.itemId, nameAr: label(l.itemId, true), nameEn: label(l.itemId, false), qtyPacks: l.qtyPacks, qtyBase: l.qtyBase, locationId: l.locationId, form: l.form, unitCostMilli: l.unitCostMilli })),
    }));
  }
}
