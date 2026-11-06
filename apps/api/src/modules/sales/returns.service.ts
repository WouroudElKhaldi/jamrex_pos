import { Injectable } from "@nestjs/common";
import type { Prisma, SaleReturn, SaleReturnLine } from "@prisma/client";
import { Fraction, fromBase, roundToStep, roundingToMilli, returnShare, toBase, withinLimit, type ReturnInput, type SaleReturnDto } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { nextNumber } from "../../core/numbering";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { CashLedger } from "../cash/cash.ledger";
import { CatalogueRepo } from "../catalogue/catalogue.repo";
import { DebtLedger } from "../customers/debt.ledger";
import { RatesService } from "../rates/rates.service";
import { StockLedger, type MoveSpec } from "../stock/stock.ledger";

const asRecord = (j: Prisma.JsonValue): Record<string, number> => (j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, number>) : {});

/**
 * Customer returns against a receipt. The refund is the returned goods' share of what was paid
 * (discounts included), handed back from the drawer of the shift taking the return, in the
 * currency the cashier picks at today's rate, rounded to a banknote with the rounding recorded.
 * Stock comes back to where the person taking the return is (a rep's van, else the shop floor),
 * or is written off as damaged.
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly db: PrismaService,
    private readonly stock: StockLedger,
    private readonly cash: CashLedger,
    private readonly catalogue: CatalogueRepo,
    private readonly rates: RatesService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly debts: DebtLedger,
  ) {}

  private toDto(r: SaleReturn & { lines: SaleReturnLine[] }, saleNumber: number, names: Map<string, { nameAr: string; nameEn: string }>): SaleReturnDto {
    return {
      id: r.id,
      number: r.number,
      saleId: r.saleId,
      saleNumber,
      at: r.at.toISOString(),
      employeeName: r.employeeName,
      reason: r.reason,
      total: r.total,
      creditAmount: r.creditAmount,
      refund: asRecord(r.refund),
      rates: asRecord(r.rates),
      roundingMilli: r.roundingMilli,
      lines: r.lines.map((l) => ({ saleLineId: l.saleLineId, nameAr: names.get(l.saleLineId)?.nameAr ?? "", nameEn: names.get(l.saleLineId)?.nameEn ?? "", qty: l.qty, amount: l.amount, condition: l.condition })),
    };
  }

  async get(id: string): Promise<SaleReturnDto> {
    const r = await this.db.saleReturn.findUnique({ where: { id }, include: { lines: true } });
    if (!r) throw new AppError("not_found");
    const sale = await this.db.sale.findUniqueOrThrow({ where: { id: r.saleId }, include: { lines: true } });
    return this.toDto(r, sale.number, new Map(sale.lines.map((l) => [l.id, l])));
  }

  async create(input: ReturnInput): Promise<SaleReturnDto> {
    const ctx = RequestContextStore.get();
    const branchId = ctx.branchId;
    const actor = ctx.actor!;
    if (!branchId) throw new AppError("forbidden", { _: ["no_branch"] });

    const existing = await this.db.saleReturn.findUnique({ where: { clientRef: input.clientRef } });
    if (existing) {
      if (existing.employeeId !== actor.employeeId) throw new AppError("conflict", { clientRef: ["reused"] });
      return this.get(existing.id);
    }
    ctx.permissions ??= await this.access.effective(actor.employeeId, branchId);
    const g = ctx.permissions;

    const id = await this.db.write(async (tx) => {
      const shift = await tx.shift.findFirst({ where: { employeeId: actor.employeeId, status: "OPEN", branchId } });
      if (!shift) throw new AppError("conflict", { _: ["no_open_shift"] });
      const sale = await tx.sale.findUnique({ where: { id: input.saleId }, include: { lines: true, voids: true } });
      if (!sale || sale.branchId !== branchId) throw new AppError("not_found");
      if (g["sell.return"]?.scope === "OWN" && sale.employeeId !== actor.employeeId) throw new AppError("not_found");
      if (sale.voids.length) throw new AppError("conflict", { _: ["already_voided"] });

      // what of each line was already brought back
      const previous = await tx.saleReturnLine.findMany({ where: { saleLineId: { in: sale.lines.map((l) => l.id) } } });
      const lines = input.lines.map((l) => {
        const sl = sale.lines.find((x) => x.id === l.saleLineId);
        if (!sl) throw new AppError("validation_failed", { lines: ["unknown_line"] });
        const before = previous.filter((p) => p.saleLineId === sl.id);
        const qtyBefore = before.reduce((n, p) => n + p.qty, 0);
        const amountBefore = before.reduce((n, p) => n + p.amount, 0);
        if (qtyBefore + l.qty > sl.qty) throw new AppError("validation_failed", { lines: [`more_than_sold:${sl.qty - qtyBefore}`] });
        return { ...l, sl, amount: returnShare(sl, qtyBefore, amountBefore, l.qty) };
      });
      const total = lines.reduce((n, l) => n + l.amount, 0);
      if (!withinLimit(g["sell.return"], total)) throw new AppError("limit_exceeded");

      // ── goods bought on account come off the debt first; only the rest is paid back ──
      let offDebt = 0;
      if (sale.customerId && sale.creditAmount > 0) {
        const earlier = await tx.saleReturn.aggregate({ where: { saleId: sale.id }, _sum: { creditAmount: true } });
        const stillOnAccount = sale.creditAmount - (earlier._sum.creditAmount ?? 0);
        offDebt = Math.max(0, Math.min(total, stillOnAccount, await this.debts.balance(tx, sale.customerId)));
      }
      const cashBack = total - offDebt;

      // ── refund in the chosen currency at today's rate, rounded to a banknote ──
      const currency = await tx.currency.findUnique({ where: { code: input.refundCurrency } });
      const base = await tx.currency.findFirstOrThrow({ where: { isBase: true } });
      if (!currency || !currency.active) throw new AppError("validation_failed", { refundCurrency: ["unknown_currency"] });
      const rate = await this.rates.rateFor(currency.code, tx);
      const priced = { code: currency.code, minorUnits: currency.minorUnits, roundingStep: currency.roundingStep, perBaseMajor: rate };
      const refundAmount = roundToStep(fromBase(cashBack, priced, base.minorUnits), currency.roundingStep, "nearest");
      // rounding = value the shop keeps (+) or gives away (−) compared with the exact refund
      const rounding = Fraction.of(cashBack).sub(toBase(refundAmount, priced, base.minorUnits));

      const number = await nextNumber(tx, "return", branchId);
      const ret = await tx.saleReturn.create({
        data: {
          branchId,
          number,
          saleId: sale.id,
          shiftId: shift.id,
          cashPlaceId: shift.cashPlaceId,
          employeeId: actor.employeeId,
          employeeName: actor.displayName,
          reason: input.reason,
          total,
          creditAmount: offDebt,
          refund: refundAmount > 0 ? { [currency.code]: refundAmount } : {},
          rates: currency.isBase ? {} : { [currency.code]: rate },
          roundingMilli: roundingToMilli(rounding),
          clientRef: input.clientRef,
          lines: { create: lines.map((l) => ({ saleLineId: l.sl.id, itemId: l.sl.itemId, packId: l.sl.packId, qty: l.qty, qtyBase: l.sl.qtyBase, amount: l.amount, condition: l.condition })) },
        },
      });

      // ── stock: back on the shop floor or the rep's van; damaged goods are written off straight away ──
      const floor = await this.stock.salesLocation(tx, branchId, actor.employeeId);
      const costs = await this.catalogue.currentCosts([...new Set(lines.map((l) => l.sl.itemId))], tx);
      const moves: MoveSpec[] = [];
      for (const l of lines) {
        const units = l.qty * l.sl.qtyBase;
        const cost = l.sl.unitCostMilli ?? costs.get(l.sl.itemId) ?? null;
        moves.push({ branchId, locationId: floor.id, itemId: l.sl.itemId, form: "LOOSE", qtyBase: units, kind: "RETURN", unitCostMilli: cost, refType: "return", refId: ret.id });
        if (l.condition === "DAMAGED")
          moves.push({ branchId, locationId: floor.id, itemId: l.sl.itemId, form: "LOOSE", qtyBase: -units, kind: "ADJUST", unitCostMilli: cost, reason: "damaged", note: input.reason, refType: "return", refId: ret.id });
      }
      await this.stock.post(tx, moves, { allowNegative: true });

      // ── cash out of my drawer ──
      if (refundAmount > 0)
        await this.cash.post(
          tx,
          [{ branchId, cashPlaceId: shift.cashPlaceId, shiftId: shift.id, currency: currency.code, amount: -refundAmount, kind: "REFUND", rateUsed: rate, refType: "return", refId: ret.id, note: input.reason }],
          { allowNegative: true },
        );

      if (offDebt > 0) await this.debts.post(tx, [{ branchId, customerId: sale.customerId!, amount: -offDebt, kind: "RETURN", refType: "return", refId: ret.id, note: input.reason }]);

      await this.audit.record(tx, { action: "sale.return", entity: "sale", entityId: sale.id, summary: `Return #${number} on sale #${sale.number}: ${total} (${refundAmount} ${currency.code})`, after: input });
      return ret.id;
    });
    return this.get(id);
  }

  async list(q: { from?: Date; to?: Date }): Promise<SaleReturnDto[]> {
    const { branchId } = RequestContextStore.get();
    const rows = await this.db.saleReturn.findMany({
      where: { branchId: branchId ?? "", ...(q.from || q.to ? { at: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lt: q.to } : {}) } } : {}) },
      include: { lines: true },
      orderBy: { number: "desc" },
      take: 200,
    });
    const sales = await this.db.sale.findMany({ where: { id: { in: rows.map((r) => r.saleId) } }, include: { lines: true } });
    const saleById = new Map(sales.map((s) => [s.id, s]));
    return rows.map((r) => {
      const s = saleById.get(r.saleId)!;
      return this.toDto(r, s.number, new Map(s.lines.map((l) => [l.id, l])));
    });
  }
}
