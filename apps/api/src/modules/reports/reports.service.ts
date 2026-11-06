import { Injectable } from "@nestjs/common";
import type { DayReportDto, ItemSalesReportDto, ItemSalesRowDto, LocationSalesReportDto, LocationSalesRowDto, MarginMonthDto, ReportRangeQuery, StockHistoryRowDto } from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
import { categoryFamily } from "../catalogue/catalogue.repo";
import { dayAfter, dayStart } from "../cash/cash.service";
import { localDay } from "../rates/rates.service";

/** Hour of the day in the store's time zone. */
const localHour = (d: Date, timeZone = process.env.TZ || "Asia/Beirut") => Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(d));

/**
 * Reports are queries over the ledgers: nothing is pre-computed, so no two reports can disagree,
 * and running the same report again always gives the same answer.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly db: PrismaService) {}

  /** The end-of-day (Z) report for one branch and one calendar day. */
  async day(date: string): Promise<DayReportDto> {
    const branchId = RequestContextStore.get().branchId;
    if (!branchId) throw new AppError("forbidden", { _: ["no_branch"] });
    const from = dayStart(date);
    const to = dayAfter(date);
    const inDay = { gte: from, lt: to };

    // ── sales ──
    const sales = await this.db.sale.findMany({ where: { branchId, at: inDay }, include: { lines: true, voids: true } });
    const kept = sales.filter((s) => s.voids.length === 0);
    const voided = sales.filter((s) => s.voids.length > 0);
    const returns = await this.db.saleReturn.findMany({ where: { branchId, at: inDay }, include: { lines: true } });
    const returnsTotal = returns.reduce((n, r) => n + r.total, 0);
    const total = kept.reduce((n, s) => n + s.total, 0);

    // margin: what was paid minus the frozen cost of what left; returned goods give their margin back
    let costMilli = 0;
    let linesWithoutCost = 0;
    const items = new Map<string, { itemId: string; nameAr: string; nameEn: string; qtyBase: number; amount: number }>();
    for (const s of kept)
      for (const l of s.lines) {
        if (l.unitCostMilli === null) linesWithoutCost++;
        else costMilli += l.unitCostMilli * l.qty * l.qtyBase;
        const it = items.get(l.itemId) ?? { itemId: l.itemId, nameAr: l.nameAr, nameEn: l.nameEn, qtyBase: 0, amount: 0 };
        it.qtyBase += l.qty * l.qtyBase;
        it.amount += l.lineTotal;
        items.set(l.itemId, it);
      }
    const saleLines = new Map((await this.db.saleLine.findMany({ where: { id: { in: returns.flatMap((r) => r.lines.map((l) => l.saleLineId)) } } })).map((l) => [l.id, l]));
    for (const r of returns)
      for (const l of r.lines) {
        const sl = saleLines.get(l.saleLineId);
        if (sl?.unitCostMilli != null) costMilli -= sl.unitCostMilli * l.qty * l.qtyBase;
        const it = items.get(l.itemId);
        if (it) {
          it.qtyBase -= l.qty * l.qtyBase;
          it.amount -= l.amount;
        }
      }
    const net = total - returnsTotal;

    const byHour = new Map<number, { hour: number; count: number; total: number }>();
    for (const s of kept) {
      const h = localHour(s.at);
      const b = byHour.get(h) ?? { hour: h, count: 0, total: 0 };
      b.count++;
      b.total += s.total;
      byHour.set(h, b);
    }

    // ── cash, per currency, in drawers and the safe (what can be counted) ──
    const places = await this.db.cashPlace.findMany({ where: { branchId, kind: { in: ["DRAWER", "SAFE"] } }, select: { id: true } });
    const moves = await this.db.cashMove.groupBy({
      by: ["currency", "kind"],
      where: { branchId, at: inDay, cashPlaceId: { in: places.map((p) => p.id) } },
      _sum: { amount: true },
    });
    const cash: DayReportDto["cash"] = {};
    for (const m of moves) {
      const c = (cash[m.currency] ??= { sales: 0, change: 0, refunds: 0, expenses: 0, otherIncome: 0, debtPayments: 0, transfers: 0, differences: 0, net: 0 });
      const n = Number(m._sum.amount ?? 0n);
      if (m.kind === "SALE") c.sales += n;
      else if (m.kind === "CHANGE") c.change += n;
      else if (m.kind === "REFUND") c.refunds += n;
      else if (m.kind === "EXPENSE" || m.kind === "SUPPLIER_PAYMENT") c.expenses += n;
      else if (m.kind === "OTHER_INCOME") c.otherIncome += n;
      else if (m.kind === "DEBT_PAYMENT") c.debtPayments += n;
      else if (m.kind === "TRANSFER") c.transfers += n;
      else if (m.kind === "COUNT_DIFF") c.differences += n;
      c.net += n;
    }

    // ── expenses paid that day, from any source ──
    const expenses = await this.db.expense.findMany({ where: { branchId, paidAt: inDay }, select: { currency: true, amount: true } });
    const expensesBy: Record<string, number> = {};
    for (const e of expenses) expensesBy[e.currency] = (expensesBy[e.currency] ?? 0) + Number(e.amount);

    // ── shifts that were open during the day ──
    const shifts = await this.db.shift.findMany({
      where: { branchId, openedAt: { lt: to }, OR: [{ closedAt: null }, { closedAt: { gte: from } }] },
      include: { counts: true },
      orderBy: { number: "asc" },
    });

    return {
      date,
      branchId,
      sales: {
        count: kept.length,
        gross: kept.reduce((n, s) => n + s.subtotal, 0),
        discounts: kept.reduce((n, s) => n + s.discount, 0),
        total,
        voids: { count: voided.length, total: voided.reduce((n, s) => n + s.total, 0) },
        returns: { count: returns.length, total: returnsTotal },
        net,
        grossMargin: net - Math.round(costMilli / 1000),
        linesWithoutCost,
        averageBasket: kept.length ? Math.round(total / kept.length) : 0,
      },
      cash,
      roundingMilli: kept.reduce((n, s) => n + s.roundingMilli, 0) + returns.reduce((n, r) => n + r.roundingMilli, 0),
      expenses: { count: expenses.length, byCurrency: expensesBy },
      shifts: shifts.map((s) => {
        const close = s.counts.filter((c) => c.stage === "CLOSE");
        return {
          id: s.id,
          number: s.number,
          employeeName: s.employeeName,
          cashPlaceId: s.cashPlaceId,
          status: s.status,
          openedAt: s.openedAt.toISOString(),
          closedAt: s.closedAt?.toISOString() ?? null,
          variance: close.length ? Object.fromEntries(close.map((c) => [c.currency, Number(c.counted - c.expected)])) : null,
        };
      }),
      topItems: [...items.values()].filter((i) => i.qtyBase > 0).sort((a, b) => b.amount - a.amount).slice(0, 10),
      byHour: [...byHour.values()].sort((a, b) => a.hour - b.hour),
    };
  }

  private branch(): string {
    const branchId = RequestContextStore.get().branchId;
    if (!branchId) throw new AppError("forbidden", { _: ["no_branch"] });
    return branchId;
  }

  /**
   * Sales per item over a period: what sold (voided receipts excluded), what came back (by the day
   * it came back), and the net. Cost and margin only for people allowed to see margins.
   */
  /** Twelve months of gross profit. Sales are what customers paid, so cart discounts are already in. */
  async margin(year: number): Promise<MarginMonthDto[]> {
    const branchId = this.branch();
    const range = { gte: dayStart(`${year}-01-01`), lt: dayAfter(`${year}-12-31`) };
    const sales = await this.db.sale.findMany({ where: { branchId, at: range, voids: { none: {} } }, select: { at: true, total: true, lines: { select: { qty: true, qtyBase: true, unitCostMilli: true } } } });
    const returns = await this.db.saleReturn.findMany({ where: { branchId, at: range }, select: { at: true, total: true, lines: { select: { saleLineId: true, qty: true, qtyBase: true } } } });
    const costs = new Map(
      (await this.db.saleLine.findMany({ where: { id: { in: returns.flatMap((r) => r.lines.map((l) => l.saleLineId)) } }, select: { id: true, unitCostMilli: true } })).map((l) => [l.id, l.unitCostMilli]),
    );
    const months = new Map<string, { sales: number; returns: number; costMilli: number; missingCost: number }>();
    for (let m = 1; m <= 12; m++) months.set(`${year}-${String(m).padStart(2, "0")}`, { sales: 0, returns: 0, costMilli: 0, missingCost: 0 });
    const at = (d: Date) => months.get(localDay(d).slice(0, 7));
    for (const s of sales) {
      const m = at(s.at);
      if (!m) continue;
      m.sales += s.total;
      for (const l of s.lines) {
        if (l.unitCostMilli === null) m.missingCost++;
        else m.costMilli += l.unitCostMilli * l.qty * l.qtyBase;
      }
    }
    for (const r of returns) {
      const m = at(r.at);
      if (!m) continue;
      m.returns += r.total;
      for (const l of r.lines) m.costMilli -= (costs.get(l.saleLineId) ?? 0) * l.qty * l.qtyBase;
    }
    return [...months].map(([month, m]) => {
      const net = m.sales - m.returns;
      const cost = Math.round(m.costMilli / 1000);
      return { month, sales: m.sales, returns: m.returns, net, cost, margin: net - cost, missingCost: m.missingCost };
    });
  }

  /**
   * Sales per place they were made (shop floor, each van…), with returns taken off the place of
   * the sale they came back from, and every day's net for the trend.
   */
  async locations(q: ReportRangeQuery): Promise<LocationSalesReportDto> {
    const branchId = this.branch();
    const showsMargin = !!RequestContextStore.get().permissions?.["reports.margin"];
    const range = { gte: dayStart(q.from), lt: dayAfter(q.to) };
    const [sales, returns, places] = await Promise.all([
      this.db.sale.findMany({ where: { branchId, at: range, voids: { none: {} } }, select: { id: true, at: true, locationId: true, total: true, creditAmount: true, lines: { select: { itemId: true, qty: true, qtyBase: true, unitCostMilli: true } } } }),
      this.db.saleReturn.findMany({ where: { branchId, at: range }, select: { saleId: true, at: true, total: true, creditAmount: true, lines: { select: { saleLineId: true, qty: true, qtyBase: true } } } }),
      this.db.location.findMany({ where: { branchId } }),
    ]);
    // a return counts against the place of the sale it came back from
    const origin = new Map((await this.db.sale.findMany({ where: { id: { in: [...new Set(returns.map((r) => r.saleId))] } }, select: { id: true, locationId: true } })).map((s) => [s.id, s.locationId]));
    const lineCost = new Map((await this.db.saleLine.findMany({ where: { id: { in: returns.flatMap((r) => r.lines.map((l) => l.saleLineId)) } }, select: { id: true, unitCostMilli: true } })).map((l) => [l.id, l.unitCostMilli]));
    const reps = new Map((await this.db.employee.findMany({ where: { id: { in: places.flatMap((p) => (p.employeeId ? [p.employeeId] : [])) } }, select: { id: true, displayName: true } })).map((e) => [e.id, e.displayName]));
    const placeOf = new Map(places.map((p) => [p.id, p]));

    type Acc = LocationSalesRowDto & { items: Set<string>; costMilli: number };
    const acc = new Map<string, Acc>();
    const row = (locationId: string | null) => {
      const key = locationId ?? "";
      let r = acc.get(key);
      if (!r) {
        const p = locationId ? placeOf.get(locationId) : undefined;
        acc.set(key, (r = { locationId, nameAr: p?.nameAr ?? "", nameEn: p?.nameEn ?? "", kind: p?.kind ?? null, repName: p?.employeeId ? (reps.get(p.employeeId) ?? null) : null, receipts: 0, pieces: 0, products: 0, sales: 0, returns: 0, net: 0, onAccount: 0, items: new Set(), costMilli: 0 }));
      }
      return r;
    };
    const days = new Map<string, number>();
    for (let d = dayStart(q.from); d < dayAfter(q.to); d = new Date(d.getTime() + 86_400_000)) days.set(localDay(d), 0);
    const addDay = (at: Date, n: number) => {
      const k = localDay(at);
      days.set(k, (days.get(k) ?? 0) + n);
    };
    for (const s of sales) {
      const r = row(s.locationId);
      r.receipts++;
      r.sales += s.total;
      r.onAccount += s.creditAmount;
      addDay(s.at, s.total);
      for (const l of s.lines) {
        r.pieces += l.qty * l.qtyBase;
        r.items.add(l.itemId);
        r.costMilli += (l.unitCostMilli ?? 0) * l.qty * l.qtyBase;
      }
    }
    for (const ret of returns) {
      const r = row(origin.get(ret.saleId) ?? null);
      r.returns += ret.total;
      r.onAccount -= ret.creditAmount;
      addDay(ret.at, -ret.total);
      for (const l of ret.lines) {
        r.pieces -= l.qty * l.qtyBase;
        r.costMilli -= (lineCost.get(l.saleLineId) ?? 0) * l.qty * l.qtyBase;
      }
    }
    const rows: LocationSalesRowDto[] = [...acc.values()]
      .map(({ items, costMilli, ...r }) => ({ ...r, products: items.size, net: r.sales - r.returns, ...(showsMargin ? { costMilli } : {}) }))
      .sort((a, b) => b.net - a.net);
    const sum = (k: "receipts" | "pieces" | "products" | "sales" | "returns" | "net" | "onAccount") => rows.reduce((n, r) => n + r[k], 0);
    return {
      from: q.from,
      to: q.to,
      rows,
      totals: { receipts: sum("receipts"), pieces: sum("pieces"), products: new Set(sales.flatMap((s) => s.lines.map((l) => l.itemId))).size, sales: sum("sales"), returns: sum("returns"), net: sum("net"), onAccount: sum("onAccount"), ...(showsMargin ? { costMilli: rows.reduce((n, r) => n + (r.costMilli ?? 0), 0) } : {}) },
      days: [...days].map(([day, net]) => ({ day, net })).sort((a, b) => a.day.localeCompare(b.day)),
      showsMargin,
    };
  }

  async items(q: ReportRangeQuery): Promise<ItemSalesReportDto> {
    const branchId = this.branch();
    const showsMargin = !!RequestContextStore.get().permissions?.["reports.margin"];
    const family = q.categoryId ? await categoryFamily(this.db, q.categoryId) : null;
    const range = { gte: dayStart(q.from), lt: dayAfter(q.to) };
    const sales = await this.db.sale.findMany({ where: { branchId, at: range, voids: { none: {} } }, select: { id: true, lines: true } });
    const returns = await this.db.saleReturn.findMany({ where: { branchId, at: range }, select: { lines: true } });
    const soldLines = new Map(
      (await this.db.saleLine.findMany({ where: { id: { in: returns.flatMap((r) => r.lines.map((l) => l.saleLineId)) } }, select: { id: true, unitCostMilli: true, nameAr: true, nameEn: true } })).map((l) => [l.id, l]),
    );

    type Acc = Omit<ItemSalesRowDto, "code" | "categoryId"> & { costMilli: number; missingCost: number; saleIds: Set<string> };
    const acc = new Map<string, Acc>();
    const row = (itemId: string, nameAr: string, nameEn: string) => {
      let r = acc.get(itemId);
      if (!r) acc.set(itemId, (r = { itemId, nameAr, nameEn, qtySold: 0, qtyReturned: 0, receipts: 0, sales: 0, returns: 0, net: 0, costMilli: 0, missingCost: 0, saleIds: new Set() }));
      return r;
    };
    for (const s of sales)
      for (const l of s.lines) {
        const r = row(l.itemId, l.nameAr, l.nameEn);
        r.qtySold += l.qty * l.qtyBase;
        r.sales += l.lineTotal;
        r.saleIds.add(s.id);
        if (l.unitCostMilli === null) r.missingCost++;
        else r.costMilli += l.unitCostMilli * l.qty * l.qtyBase;
      }
    for (const ret of returns)
      for (const l of ret.lines) {
        const sl = soldLines.get(l.saleLineId);
        const r = row(l.itemId, sl?.nameAr ?? "", sl?.nameEn ?? "");
        r.qtyReturned += l.qty * l.qtyBase;
        r.returns += l.amount;
        if (sl?.unitCostMilli != null) r.costMilli -= sl.unitCostMilli * l.qty * l.qtyBase;
      }

    // the item's own name (size, variant), not the pack name a receipt line carries
    const items = new Map(
      (await this.db.item.findMany({ where: { id: { in: [...acc.keys()] } }, select: { id: true, code: true, categoryId: true, nameAr: true, nameEn: true, sizeAr: true, sizeEn: true, variantAr: true, variantEn: true } })).map((i) => [
        i.id,
        { code: i.code, categoryId: i.categoryId, nameAr: [i.nameAr, i.sizeAr, i.variantAr].filter(Boolean).join(" · "), nameEn: [i.nameEn, i.sizeEn, i.variantEn].filter(Boolean).join(" · ") },
      ]),
    );
    const rows: ItemSalesRowDto[] = [...acc.values()]
      .map(({ saleIds, costMilli, missingCost, ...r }) => ({
        ...r,
        nameAr: items.get(r.itemId)?.nameAr || r.nameAr,
        nameEn: items.get(r.itemId)?.nameEn || r.nameEn,
        code: items.get(r.itemId)?.code ?? "",
        categoryId: items.get(r.itemId)?.categoryId ?? null,
        receipts: saleIds.size,
        net: r.sales - r.returns,
        ...(showsMargin ? { costMilli, missingCost } : {}),
      }))
      .filter((r) => !family || (r.categoryId !== null && family.includes(r.categoryId)))
      .sort((a, b) => b.net - a.net);

    const sum = (k: "qtySold" | "qtyReturned" | "sales" | "returns" | "net") => rows.reduce((n, r) => n + r[k], 0);
    return {
      from: q.from,
      to: q.to,
      rows,
      totals: { qtySold: sum("qtySold"), qtyReturned: sum("qtyReturned"), sales: sum("sales"), returns: sum("returns"), net: sum("net"), ...(showsMargin ? { costMilli: rows.reduce((n, r) => n + (r.costMilli ?? 0), 0) } : {}) },
      showsMargin,
    };
  }

  /**
   * Stock per item over a period, all locations together: what was there at the start, what came
   * in, sold (voids give it back), came back from customers, was corrected, and what's left.
   * Transfers and opened cartons move stock without changing the total, so they don't show.
   */
  async stock(q: ReportRangeQuery): Promise<StockHistoryRowDto[]> {
    const branchId = this.branch();
    const from = dayStart(q.from);
    const before = await this.db.stockMove.groupBy({ by: ["itemId"], where: { branchId, at: { lt: from } }, _sum: { qtyBase: true } });
    const during = await this.db.stockMove.groupBy({ by: ["itemId", "kind"], where: { branchId, at: { gte: from, lt: dayAfter(q.to) } }, _sum: { qtyBase: true } });
    const acc = new Map<string, { opening: number; received: number; sold: number; returned: number; adjusted: number; moved: number }>();
    const get = (id: string) => {
      let r = acc.get(id);
      if (!r) acc.set(id, (r = { opening: 0, received: 0, sold: 0, returned: 0, adjusted: 0, moved: 0 }));
      return r;
    };
    for (const b of before) get(b.itemId).opening += b._sum.qtyBase ?? 0;
    for (const d of during) {
      const r = get(d.itemId);
      const n = d._sum.qtyBase ?? 0;
      if (d.kind === "RECEIVE") r.received += n;
      else if (d.kind === "SALE" || d.kind === "VOID" || d.kind === "DELIVERY") r.sold -= n;
      else if (d.kind === "RETURN") r.returned += n;
      else if (d.kind === "TRANSFER" || d.kind === "REPACK") r.moved += n;
      else r.adjusted += n;
    }
    const items = await this.db.item.findMany({
      where: { id: { in: [...acc.keys()] }, ...(q.categoryId ? { categoryId: { in: await categoryFamily(this.db, q.categoryId) } } : {}) },
      select: { id: true, code: true, nameAr: true, nameEn: true, sizeAr: true, sizeEn: true, variantAr: true, variantEn: true },
      orderBy: { nameEn: "asc" },
    });
    return items
      .map((i) => {
        const r = acc.get(i.id)!;
        const { id, ...names } = i;
        return { itemId: id, ...names, opening: r.opening, received: r.received, sold: r.sold, returned: r.returned, adjusted: r.adjusted, closing: r.opening + r.received - r.sold + r.returned + r.adjusted + r.moved };
      })
      .filter((r) => r.opening !== 0 || r.received || r.sold || r.returned || r.adjusted || r.closing !== 0);
  }
}
