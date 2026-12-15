import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { Prisma, Sale, SaleLine, SaleReturn, SaleReturnLine, SaleVoid } from "@prisma/client";
import {
  asBase,
  creditRoom,
  manualDiscountBp,
  priceCart,
  roundingToMilli,
  settle,
  withinLimit,
  type HeldSaleDto,
  type MyDayDto,
  type MyStockDto,
  type PriceListKey,
  type HoldInput,
  type Page,
  type PricedCurrency,
  type SaleDto,
  type SaleInput,
  type SalesQuery,
  type TillStateDto,
} from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { nextNumber } from "../../core/numbering";
import { currentTaxBp } from "../settings/settings.service";
import { fullyReturnedSales } from "./returns.service";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { CashLedger } from "../cash/cash.ledger";
import { dayAfter, dayStart } from "../cash/cash.service";
import { CatalogueRepo, RETAIL_LIST } from "../catalogue/catalogue.repo";
import { DiscountsService } from "../catalogue/discounts.service";
import { CouponsService } from "../catalogue/coupons.service";
import { DebtLedger } from "../customers/debt.ledger";
import { PushService } from "../push/push.service";
import { RatesService, localDay } from "../rates/rates.service";
import { StockLedger, type MoveSpec } from "../stock/stock.ledger";

type SaleRow = Sale & { lines: SaleLine[]; voids: SaleVoid[] };
type ReturnRow = SaleReturn & { lines: SaleReturnLine[] };
const asRecord = (j: Prisma.JsonValue): Record<string, number> => (j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, number>) : {});

/** Internal: the sale went over the customer's limit. Rolls back, then the manager is told. */
class CreditRefused extends Error {
  constructor(readonly customer: string) {
    super("credit_limit");
  }
}

@Injectable()
export class SalesService {
  constructor(
    private readonly db: PrismaService,
    private readonly catalogue: CatalogueRepo,
    private readonly discounts: DiscountsService,
    private readonly coupons: CouponsService,
    private readonly stock: StockLedger,
    private readonly cash: CashLedger,
    private readonly rates: RatesService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly debts: DebtLedger,
    private readonly push: PushService,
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

  private toDto(s: SaleRow, returns: ReturnRow[] = []): SaleDto {
    const v = s.voids[0];
    const returnedLines = (lineId: string) => returns.flatMap((r) => r.lines).filter((l) => l.saleLineId === lineId);
    return {
      id: s.id,
      number: s.number,
      at: s.at.toISOString(),
      shiftId: s.shiftId,
      employeeName: s.employeeName,
      customerName: s.customerName,
      customerId: s.customerId,
      taxBp: s.taxBp,
      creditAmount: s.creditAmount,
      priceList: s.priceListId,
      lines: s.lines.map((l) => ({
        id: l.id,
        itemId: l.itemId,
        packId: l.packId,
        nameAr: l.nameAr,
        nameEn: l.nameEn,
        qty: l.qty,
        qtyBase: l.qtyBase,
        unitPrice: l.unitPrice,
        discountBp: l.discountBp,
        lineTotal: l.lineTotal,
        returnedQty: returnedLines(l.id).reduce((n, x) => n + x.qty, 0),
        returnedAmount: returnedLines(l.id).reduce((n, x) => n + x.amount, 0),
      })),
      subtotal: s.subtotal,
      discount: s.discount,
      total: s.total,
      discountBp: s.discountBp,
      couponCode: s.couponCode,
      couponOff: s.couponOff,
      rates: asRecord(s.rates),
      tendered: asRecord(s.tendered),
      change: asRecord(s.change),
      roundingMilli: s.roundingMilli,
      approvedBy: s.approvedBy,
      voided: v ? { reason: v.reason, actorName: v.actorName, at: v.at.toISOString() } : null,
      returns: returns.map((r) => ({
        id: r.id,
        number: r.number,
        total: r.total,
        at: r.at.toISOString(),
        employeeName: r.employeeName,
        reason: r.reason,
        lines: r.lines.map((l) => {
          const sold = s.lines.find((x) => x.id === l.saleLineId);
          return { saleLineId: l.saleLineId, nameAr: sold?.nameAr ?? "", nameEn: sold?.nameEn ?? "", qty: l.qty, amount: l.amount, condition: l.condition };
        }),
      })),
    };
  }

  /** Returns made against these sales, grouped by sale id. */
  private async returnsOf(saleIds: string[]): Promise<Map<string, ReturnRow[]>> {
    const rows = saleIds.length ? await this.db.saleReturn.findMany({ where: { saleId: { in: saleIds } }, include: { lines: true }, orderBy: { number: "asc" } }) : [];
    const out = new Map<string, ReturnRow[]>();
    for (const r of rows) out.set(r.saleId, [...(out.get(r.saleId) ?? []), r]);
    return out;
  }

  private async load(id: string): Promise<SaleDto> {
    const s = await this.db.sale.findUnique({ where: { id }, include: { lines: true, voids: true } });
    if (!s) throw new AppError("not_found");
    return this.toDto(s, (await this.returnsOf([s.id])).get(s.id));
  }

  /** The currencies the till accepts, each with the rate frozen for this sale. */
  private async pricedCurrencies(tx: Tx): Promise<{ base: PricedCurrency; all: PricedCurrency[] }> {
    const rows = await tx.currency.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
    const all: PricedCurrency[] = [];
    for (const c of rows) {
      const spec = { code: c.code, minorUnits: c.minorUnits, roundingStep: c.roundingStep };
      all.push(c.isBase ? asBase(spec) : { ...spec, perBaseMajor: await this.rates.rateFor(c.code, tx) });
    }
    const base = all.find((c) => rows.find((r) => r.code === c.code)?.isBase);
    if (!base) throw new AppError("not_set_up");
    return { base, all };
  }

  // ───────────── till state ─────────────

  async tillState(): Promise<TillStateDto> {
    const { actor } = this.ctx();
    const shift = await this.db.shift.findFirst({ where: { employeeId: actor.employeeId, status: "OPEN" } });
    const status = await this.rates.status();
    const rates: Record<string, number> = {};
    for (const [code, r] of Object.entries(status.current)) if (r) rates[code] = r.perBaseMajor;
    return {
      shift: shift ? { id: shift.id, number: shift.number, cashPlaceId: shift.cashPlaceId } : null,
      rates,
      rateConfirmedToday: status.confirmedToday,
    };
  }

  // ───────────── checkout ─────────────

  /**
   * One checkout, all or nothing: prices are re-read from the database, the payment is settled
   * with the shared money code, stock leaves the shop floor, cash enters the drawer per currency
   * and change leaves it. A retry with the same clientRef returns the first sale.
   */
  async create(input: SaleInput): Promise<SaleDto> {
    const { branchId, actor } = this.ctx();
    const existing = await this.db.sale.findUnique({ where: { clientRef: input.clientRef } });
    if (existing) {
      if (existing.employeeId !== actor.employeeId) throw new AppError("conflict", { clientRef: ["reused"] });
      return this.load(existing.id);
    }
    const g = await this.grants();
    const listId = input.priceList;
    if (listId !== RETAIL_LIST && g["sell.wholesale_price"] === undefined) throw new AppError("forbidden", { priceList: ["no_wholesale_permission"] });

    const credit = input.creditAmount;
    if (credit > 0) {
      if (g["sell.credit"] === undefined) throw new AppError("forbidden", { creditAmount: ["no_credit_permission"] });
      if (!withinLimit(g["sell.credit"], credit)) throw new AppError("limit_exceeded", { creditAmount: ["credit_over_own_limit"] });
    }

    const id = await this.db.write(async (tx) => {
      const shift = await tx.shift.findFirst({ where: { employeeId: actor.employeeId, status: "OPEN", branchId } });
      if (!shift) throw new AppError("conflict", { _: ["no_open_shift"] });
      if (!(await this.rates.status(tx)).confirmedToday) throw new AppError("conflict", { _: ["rate_not_confirmed"] });

      // ── price every line from the database, never from the till ──
      const packs = await tx.pack.findMany({ where: { id: { in: input.lines.map((l) => l.packId) } }, include: { item: true } });
      const packById = new Map(packs.map((p) => [p.id, p]));
      // the list's own price for the pack, else retail less the list's discount
      const prices = await this.catalogue.listPrices(packs.map((p) => p.id), listId, tx);
      const raw = input.lines.map((l) => {
        const pack = packById.get(l.packId);
        if (!pack || !pack.active || !pack.item.active) throw new AppError("validation_failed", { lines: ["unknown_pack"] });
        const unitPrice = prices.get(pack.id);
        if (unitPrice === null || unitPrice === undefined) throw new AppError("validation_failed", { lines: [`no_price:${pack.item.nameEn}`] });
        return { ...l, pack, unitPrice };
      });
      // automatic discounts: the best running one per line, unless the cashier's own is bigger
      const auto = await this.discounts.forLines(tx, raw, listId);
      const lines = raw.map((l, i) => {
        const a = auto[i];
        return { ...l, discountBp: Math.max(l.discountBp, a?.discountBp ?? 0), discountId: a && a.discountBp >= l.discountBp ? a.id : null };
      });
      // a coupon comes off last; the cart must reach its minimum before it
      const coupon = input.couponCode ? await this.coupons.resolve(input.couponCode, tx) : null;
      const cart = priceCart(lines, input.discountBp, coupon);
      if (coupon && cart.total + cart.couponOff < coupon.minTotal) throw new AppError("validation_failed", { couponCode: ["coupon_min_total"] });
      // the cashier's limit covers only what they added on top of the automatic discounts (the coupon isn't theirs)
      const autoCart = priceCart(lines.map((l, i) => ({ ...l, discountBp: auto[i]?.discountBp ?? 0 })), 0);
      const manualBp = manualDiscountBp({ discount: cart.discount - cart.couponOff }, autoCart);
      if (manualBp > 0 && !withinLimit(g["sell.discount"], manualBp)) throw new AppError("limit_exceeded", { discountBp: ["discount_over_limit"] });
      if (cart.total !== input.expectedTotal) throw new AppError("conflict", { _: ["price_changed"] });

      // ── the customer's account: serializable, so two sales can't both slip under the limit ──
      const customer = input.customerId ? await this.debts.customer(tx, input.customerId, branchId) : null;
      if (customer && !customer.active) throw new AppError("validation_failed", { customerId: ["customer_inactive"] });
      if (customer && credit > 0 && credit > creditRoom(customer.creditLimit, await this.debts.balance(tx, customer.id)))
        throw new CreditRefused(customer.name);

      // ── settle what's paid now at the frozen rates; the rest stays on the account ──
      const { base, all } = await this.pricedCurrencies(tx);
      for (const code of Object.keys(input.tendered)) if (!all.some((c) => c.code === code)) throw new AppError("validation_failed", { tendered: ["unknown_currency"] });
      const result = settle({ totalBase: cart.total - credit, baseCode: base.code, baseMinorUnits: base.minorUnits, currencies: all, tendered: input.tendered, changeKind: input.changeKind });
      if (!result.ok) throw new AppError("validation_failed", { tendered: [result.reason] });
      const rates = Object.fromEntries(all.filter((c) => c.code !== base.code).map((c) => [c.code, c.perBaseMajor]));
      const tendered = Object.fromEntries(Object.entries(input.tendered).filter(([, n]) => n > 0));

      // ── the sale and its lines, prices and costs frozen ──
      const costs = await this.catalogue.currentCosts([...new Set(lines.map((l) => l.pack.itemId))], tx);
      const place = await this.stock.salesLocation(tx, branchId, actor.employeeId);
      const number = await nextNumber(tx, "sale", branchId);
      const sale = await tx.sale.create({
        data: {
          branchId,
          number,
          clientRef: input.clientRef,
          shiftId: shift.id,
          cashPlaceId: shift.cashPlaceId,
          employeeId: actor.employeeId,
          employeeName: actor.displayName,
          customerName: customer?.name ?? input.customerName ?? "",
          customerId: customer?.id ?? null,
          locationId: place.id,
          creditAmount: credit,
          taxBp: await currentTaxBp(tx),
          priceListId: listId,
          subtotal: cart.subtotal,
          discount: cart.discount,
          total: cart.total,
          discountBp: input.discountBp,
          couponId: coupon?.id ?? null,
          couponCode: coupon?.code ?? null,
          couponOff: cart.couponOff,
          rates,
          tendered,
          change: result.change,
          roundingMilli: roundingToMilli(result.roundingBase),
          lines: {
            create: lines.map((l, i) => ({
              itemId: l.pack.itemId,
              packId: l.pack.id,
              nameAr: [l.pack.item.nameAr, l.pack.item.sizeAr, l.pack.item.variantAr, l.pack.qtyBase > 1 ? l.pack.nameAr : ""].filter(Boolean).join(" · "),
              nameEn: [l.pack.item.nameEn, l.pack.item.sizeEn, l.pack.item.variantEn, l.pack.qtyBase > 1 ? l.pack.nameEn : ""].filter(Boolean).join(" · "),
              qty: l.qty,
              qtyBase: l.pack.qtyBase,
              unitPrice: l.unitPrice,
              discountBp: l.discountBp,
              discountId: l.discountId,
              lineTotal: cart.lines[i]!.lineTotal,
              unitCostMilli: costs.get(l.pack.itemId) ?? null,
            })),
          },
        },
      });

      // ── stock leaves the shop floor or the rep's van: cartons from sealed stock when there is some ──
      // Singles come from loose stock; when there aren't enough loose, sealed cartons are opened
      // (a REPACK pair inside this sale, so a void puts the cartons back too).
      const moves: MoveSpec[] = [];
      const pending = new Map<string, number>(); // `${itemId}:${form}` → units already moved in this sale
      const have = async (itemId: string, form: "SEALED" | "LOOSE") => (await this.stock.onHand(tx, { itemId, locationId: place.id, form })) + (pending.get(`${itemId}:${form}`) ?? 0);
      const move = (itemId: string, form: "SEALED" | "LOOSE", qtyBase: number, kind: "SALE" | "REPACK", groupId?: string) => {
        pending.set(`${itemId}:${form}`, (pending.get(`${itemId}:${form}`) ?? 0) + qtyBase);
        moves.push({ branchId, locationId: place.id, itemId, form, qtyBase, kind, unitCostMilli: costs.get(itemId) ?? null, refType: "sale", refId: sale.id, ...(groupId ? { groupId } : {}) });
      };
      const cartonSize = new Map<string, number>();
      for (const p of await tx.pack.findMany({ where: { itemId: { in: lines.map((l) => l.pack.itemId) }, active: true, qtyBase: { gt: 1 } } }))
        cartonSize.set(p.itemId, Math.min(cartonSize.get(p.itemId) ?? Infinity, p.qtyBase));
      for (const l of lines) {
        if (!l.pack.item.trackStock) continue;
        const itemId = l.pack.itemId;
        const units = l.qty * l.pack.qtyBase;
        const sealed = await have(itemId, "SEALED");
        if (l.pack.qtyBase > 1 && sealed >= units) {
          move(itemId, "SEALED", -units, "SALE");
          continue;
        }
        const size = cartonSize.get(itemId);
        const short = units - Math.max(0, await have(itemId, "LOOSE"));
        if (size && short > 0 && sealed >= size) {
          const open = Math.min(Math.ceil(short / size), Math.floor(sealed / size)) * size;
          const groupId = randomUUID();
          move(itemId, "SEALED", -open, "REPACK", groupId);
          move(itemId, "LOOSE", open, "REPACK", groupId);
        }
        move(itemId, "LOOSE", -units, "SALE");
      }
      // a till sale is never blocked by a wrong count (the negative shows on the stock screen), but a
      // van can't hand over what it isn't carrying
      if (moves.length) await this.stock.post(tx, moves, { allowNegative: place.kind !== "VAN" });

      // ── cash in per currency, change out per currency ──
      const rateOf = (code: string) => all.find((c) => c.code === code)!.perBaseMajor;
      await this.cash.post(
        tx,
        [
          ...Object.entries(tendered).map(([currency, amount]) => ({ branchId, cashPlaceId: shift.cashPlaceId, shiftId: shift.id, currency, amount, kind: "SALE" as const, rateUsed: rateOf(currency), refType: "sale", refId: sale.id })),
          ...Object.entries(result.change).map(([currency, amount]) => ({ branchId, cashPlaceId: shift.cashPlaceId, shiftId: shift.id, currency, amount: -amount, kind: "CHANGE" as const, rateUsed: rateOf(currency), refType: "sale", refId: sale.id })),
        ],
        { allowNegative: true },
      );

      if (customer && credit > 0) await this.debts.post(tx, [{ branchId, customerId: customer.id, amount: credit, kind: "SALE", refType: "sale", refId: sale.id }]);

      if (input.quoteId) {
        const taken = await tx.quote.updateMany({ where: { id: input.quoteId, branchId, status: "OPEN" }, data: { status: "ACCEPTED", saleId: sale.id, closedById: actor.employeeId, closedByName: actor.displayName, closedAt: new Date() } });
        if (taken.count === 0) throw new AppError("conflict", { quoteId: ["quote_not_open"] });
      }

      await this.audit.record(tx, { action: "sale.create", entity: "sale", entityId: sale.id, summary: `Sale #${number}: ${cart.total} (${lines.length} line(s))${credit ? `, ${credit} on account` : ""}` });
      return sale.id;
    }).catch(async (e: unknown) => {
      // The same checkout can arrive twice together (a double tap, a resent request). The second one fails on
      // whatever the first already used up (the clientRef, the coupon, the quote): it gets the first sale back.
      const twin = await this.db.sale.findUnique({ where: { clientRef: input.clientRef }, select: { id: true, employeeId: true } });
      if (twin && twin.employeeId === actor.employeeId) return twin.id;
      if (e instanceof CreditRefused) {
        this.push.toPermission(branchId, ["customers.credit_limit"], { kind: "credit_refused", customer: e.customer, by: actor.displayName }, actor.employeeId);
        throw new AppError("limit_exceeded", { creditAmount: ["credit_limit"] });
      }
      throw e;
    });
    return this.load(id);
  }

  // ───────────── the phone app ─────────────

  /** What this person is carrying: their van, or the shop floor. */
  async myStock(): Promise<MyStockDto> {
    const { branchId, actor } = this.ctx();
    const place = await this.stock.salesLocation(this.db, branchId, actor.employeeId);
    const rows = await this.db.stockMove.groupBy({ by: ["itemId", "form"], where: { locationId: place.id }, _sum: { qtyBase: true } });
    const levels: MyStockDto["levels"] = {};
    for (const r of rows) {
      const level = (levels[r.itemId] ??= { sealed: 0, loose: 0 });
      if (r.form === "SEALED") level.sealed += r._sum.qtyBase ?? 0;
      else level.loose += r._sum.qtyBase ?? 0;
    }
    return { location: { id: place.id, kind: place.kind, nameAr: place.nameAr, nameEn: place.nameEn }, levels };
  }

  /** This person's day, for the first screen of the phone app. Voided sales don't count. */
  async myDay(): Promise<MyDayDto> {
    const { branchId, actor } = this.ctx();
    const today = localDay(new Date());
    const at = { gte: dayStart(today), lt: dayAfter(today) };
    const mine = { branchId, employeeId: actor.employeeId, at };
    const [sales, collected, returns] = await Promise.all([
      this.db.sale.findMany({ where: { ...mine, voids: { none: {} } }, select: { total: true, creditAmount: true } }),
      this.db.debtPayment.aggregate({ where: mine, _sum: { amount: true } }),
      this.db.saleReturn.aggregate({ where: mine, _sum: { total: true } }),
    ]);
    return {
      sales: sales.length,
      total: sales.reduce((n, s) => n + s.total, 0),
      onCredit: sales.reduce((n, s) => n + s.creditAmount, 0),
      collected: collected._sum.amount ?? 0,
      returns: returns._sum.total ?? 0,
    };
  }

  // ───────────── reading ─────────────

  /** A sale as printed on a document (an invoice): the document's own permission decides who sees it. */
  async forDocument(id: string, branchId: string): Promise<SaleDto> {
    const s = await this.db.sale.findUnique({ where: { id }, include: { lines: true, voids: true } });
    if (!s || s.branchId !== branchId) throw new AppError("not_found");
    return this.toDto(s, (await this.returnsOf([s.id])).get(s.id));
  }

  async get(id: string): Promise<SaleDto> {
    const { branchId, actor } = this.ctx();
    const s = await this.db.sale.findUnique({ where: { id }, include: { lines: true, voids: true } });
    if (!s || s.branchId !== branchId) throw new AppError("not_found");
    const g = await this.grants();
    const returnsAny = g["sell.return"] && g["sell.return"].scope !== "OWN";
    if (g["sales.view"]?.scope === "OWN" && s.employeeId !== actor.employeeId && !g["sell.void"] && !returnsAny) throw new AppError("not_found");
    return this.toDto(s, (await this.returnsOf([s.id])).get(s.id));
  }

  /** Sales list; a cashier with "own" scope sees only their own. */
  async list(q: SalesQuery): Promise<Page<SaleDto>> {
    const { branchId, actor } = this.ctx();
    const g = await this.grants();
    const own = g["sales.view"]?.scope === "OWN";
    const where: Prisma.SaleWhereInput = {
      branchId,
      ...(own ? { employeeId: actor.employeeId } : {}),
      ...(q.shiftId ? { shiftId: q.shiftId } : {}),
      ...(q.number ? { number: q.number } : {}),
      ...(q.from || q.to ? { at: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } } : {}),
      ...(q.customer ? { customerName: { contains: q.customer, mode: "insensitive" } } : {}),
      ...(q.employee ? { employeeName: { contains: q.employee, mode: "insensitive" } } : {}),
      ...(q.credit ? { creditAmount: q.credit === "yes" ? { gt: 0 } : 0 } : {}),
      ...(q.priceList ? { priceListId: q.priceList } : {}),
      ...(q.totalMin !== undefined || q.totalMax !== undefined ? { total: { gte: q.totalMin, lte: q.totalMax } } : {}),
      ...(q.status ? await this.statusFilter(branchId, q.status) : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.sale.findMany({ where, include: { lines: true, voids: true }, orderBy: { number: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.db.sale.count({ where }),
    ]);
    const returns = await this.returnsOf(rows.map((s) => s.id));
    return { items: rows.map((s) => this.toDto(s, returns.get(s.id))), nextCursor: null, total };
  }

  private async statusFilter(branchId: string, status: NonNullable<SalesQuery["status"]>): Promise<Prisma.SaleWhereInput> {
    if (status === "voided") return { voids: { some: {} } };
    const touched = (await this.db.saleReturn.findMany({ where: { branchId }, select: { saleId: true }, distinct: ["saleId"] })).map((r) => r.saleId);
    if (status === "clean") return { voids: { none: {} }, id: { notIn: touched } };
    const full = await fullyReturnedSales(this.db, branchId);
    return status === "full" ? { id: { in: full } } : { id: { in: touched.filter((id) => !full.includes(id)) } };
  }

  // ───────────── void ─────────────

  /**
   * Cancelling a sale while its drawer's shift is still open: stock comes back to where it left,
   * the cash taken goes back out of the same drawer and the change comes back in. Nothing about
   * the original sale changes; a SaleVoid row records who, when and why.
   */
  async void(id: string, reason: string): Promise<SaleDto> {
    const { branchId } = this.ctx();
    const g = await this.grants();
    const voided = await this.db.write(async (tx) => {
      const s = await tx.sale.findUnique({ where: { id }, include: { voids: true } });
      if (!s || s.branchId !== branchId) throw new AppError("not_found");
      if (s.voids.length) throw new AppError("conflict", { _: ["already_voided"] });
      if (!withinLimit(g["sell.void"], s.total)) throw new AppError("limit_exceeded");
      const shift = await tx.shift.findUnique({ where: { id: s.shiftId } });
      if (!shift || shift.status !== "OPEN") throw new AppError("conflict", { _: ["shift_closed_use_return"] });

      const stockOut = await tx.stockMove.findMany({ where: { refType: "sale", refId: s.id } });
      if (stockOut.length)
        await this.stock.post(
          tx,
          stockOut.map((m) => ({ branchId: m.branchId, locationId: m.locationId, itemId: m.itemId, form: m.form, qtyBase: -m.qtyBase, kind: "VOID" as const, unitCostMilli: m.unitCostMilli, refType: "void", refId: s.id })),
        );
      const cashMoves = await tx.cashMove.findMany({ where: { refType: "sale", refId: s.id } });
      await this.cash.post(
        tx,
        cashMoves.map((m) => ({ branchId: m.branchId, cashPlaceId: m.cashPlaceId, shiftId: m.shiftId, currency: m.currency, amount: -Number(m.amount), kind: "REFUND" as const, rateUsed: m.rateUsed, refType: "void", refId: s.id })),
        { allowNegative: true },
      );
      // what was left on the customer's account comes off it again, and only that sale's share
      if (s.customerId && s.creditAmount > 0)
        await this.debts.post(tx, [{ branchId, customerId: s.customerId, amount: -s.creditAmount, kind: "VOID", refType: "void", refId: s.id, note: reason }]);
      const actor = RequestContextStore.get().actor!;
      await tx.saleVoid.create({ data: { saleId: s.id, reason, actorId: actor.employeeId, actorName: actor.displayName } });
      await this.audit.record(tx, { action: "sale.void", entity: "sale", entityId: s.id, summary: `Sale #${s.number} voided: ${reason}` });
      return s;
    });
    const by = RequestContextStore.get().actor!;
    this.push.toPermission(branchId, ["reports.control"], { kind: "sale_void", number: voided.number, amount: await this.push.amount(voided.total), by: by.displayName }, by.employeeId);
    return this.load(id);
  }

  // ───────────── held carts ─────────────

  async holds(): Promise<HeldSaleDto[]> {
    const { branchId, actor } = this.ctx();
    const rows = await this.db.heldSale.findMany({ where: { branchId, employeeId: actor.employeeId }, orderBy: { createdAt: "asc" } });
    return rows.map((h) => {
      const data = h.cart as { lines: HeldSaleDto["cart"]; discountBp: number; priceList?: PriceListKey };
      return { id: h.id, label: h.label, createdAt: h.createdAt.toISOString(), cart: data.lines, discountBp: data.discountBp, priceList: data.priceList ?? "retail" };
    });
  }

  async hold(input: HoldInput): Promise<HeldSaleDto> {
    const { branchId, actor } = this.ctx();
    if ((await this.db.heldSale.count({ where: { branchId, employeeId: actor.employeeId } })) >= 20) throw new AppError("conflict", { _: ["too_many_held"] });
    const h = await this.db.heldSale.create({ data: { branchId, employeeId: actor.employeeId, label: input.label, cart: { lines: input.cart, discountBp: input.discountBp, priceList: input.priceList } } });
    return { id: h.id, label: h.label, createdAt: h.createdAt.toISOString(), cart: input.cart, discountBp: input.discountBp, priceList: input.priceList };
  }

  /** Taking a held cart back: it's returned once and removed. */
  async resume(id: string): Promise<HeldSaleDto> {
    const { branchId, actor } = this.ctx();
    const h = await this.db.heldSale.findUnique({ where: { id } });
    if (!h || h.branchId !== branchId || h.employeeId !== actor.employeeId) throw new AppError("not_found");
    await this.db.heldSale.delete({ where: { id } });
    const data = h.cart as { lines: HeldSaleDto["cart"]; discountBp: number; priceList?: PriceListKey };
    return { id: h.id, label: h.label, createdAt: h.createdAt.toISOString(), cart: data.lines, discountBp: data.discountBp, priceList: data.priceList ?? "retail" };
  }
}
