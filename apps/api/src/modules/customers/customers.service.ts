import { Injectable } from "@nestjs/common";
import type { Customer, DebtMove, Prisma } from "@prisma/client";
import {
  ageDebts,
  asBase,
  normalizeSearch,
  openDebts,
  roundingToMilli,
  settle,
  withinLimit,
  type CustomerDetailDto,
  type CustomerDto,
  type CustomerInput,
  type CustomersQuery,
  type DebtPaymentDto,
  type DebtPaymentInput,
  type OpeningDebtInput,
  type Page,
  type PricedCurrency,
  type ReceivableRowDto,
  type StatementLineDto,
  type WriteOffInput,
} from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { nextNumber } from "../../core/numbering";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { CashLedger } from "../cash/cash.ledger";
import { PushService } from "../push/push.service";
import { RatesService } from "../rates/rates.service";
import { DebtLedger } from "./debt.ledger";

const STATEMENT_ROWS = 2000;
const asRecord = (j: Prisma.JsonValue): Record<string, number> => (j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, number>) : {});

/** Customers, what they owe, and money taken on their account. */
@Injectable()
export class CustomersService {
  constructor(
    private readonly db: PrismaService,
    private readonly debts: DebtLedger,
    private readonly cash: CashLedger,
    private readonly rates: RatesService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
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

  private toDto(c: Customer, balance: number): CustomerDto {
    return { id: c.id, name: c.name, phone: c.phone, address: c.address, taxNumber: c.taxNumber, notes: c.notes, creditLimit: c.creditLimit, priceListId: c.priceListId, active: c.active, balance };
  }

  private async balances(ids: string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows = await this.db.debtMove.groupBy({ by: ["customerId"], where: { customerId: { in: ids } }, _sum: { amount: true } });
    return new Map(rows.map((r) => [r.customerId, r._sum.amount ?? 0]));
  }

  async list(q: CustomersQuery): Promise<Page<CustomerDto>> {
    const { branchId } = this.ctx();
    const tokens = q.q ? normalizeSearch(q.q).split(" ").filter(Boolean).slice(0, 6) : [];
    const owing = q.owing
      ? (await this.db.debtMove.groupBy({ by: ["customerId"], where: { branchId }, _sum: { amount: true }, having: { amount: { _sum: { gt: 0 } } } })).map((r) => r.customerId)
      : null;
    const where: Prisma.CustomerWhereInput = {
      branchId,
      ...(tokens.length ? { AND: tokens.map((t) => ({ searchName: { contains: t } })) } : {}),
      ...(q.address ? { address: { contains: q.address, mode: "insensitive" } } : {}),
      ...(q.active ? { active: q.active === "yes" } : {}),
    };
    const ranged = q.balanceMin !== undefined || q.balanceMax !== undefined ? await this.balanceBetween(branchId, q.balanceMin, q.balanceMax) : null;
    where.AND = [...((where.AND as Prisma.CustomerWhereInput[]) ?? []), ...(owing ? [{ id: { in: owing } }] : []), ...(ranged ? [ranged] : [])];
    const orderBy: Prisma.CustomerOrderByWithRelationInput[] = [{ searchName: "asc" }, { id: "asc" }];
    if (q.page) {
      const [rows, total] = await Promise.all([this.db.customer.findMany({ where, orderBy, skip: (q.page - 1) * q.limit, take: q.limit }), this.db.customer.count({ where })]);
      const balances = await this.balances(rows.map((c) => c.id));
      return { items: rows.map((c) => this.toDto(c, balances.get(c.id) ?? 0)), nextCursor: null, total };
    }
    const rows = await this.db.customer.findMany({ where, orderBy, take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}) });
    const page = rows.slice(0, q.limit);
    const balances = await this.balances(page.map((c) => c.id));
    return { items: page.map((c) => this.toDto(c, balances.get(c.id) ?? 0)), nextCursor: rows.length > q.limit ? page[page.length - 1]!.id : null };
  }

  /** Customers with no debt moves have a balance of 0, so a range holding 0 is "everyone but those outside it". */
  private async balanceBetween(branchId: string, min = -Infinity, max = Infinity): Promise<Prisma.CustomerWhereInput> {
    const sums = await this.db.debtMove.groupBy({ by: ["customerId"], where: { branchId }, _sum: { amount: true } });
    const inside = (n: number) => n >= min && n <= max;
    const pick = (keep: boolean) => sums.filter((s) => inside(s._sum.amount ?? 0) === keep).map((s) => s.customerId);
    return inside(0) ? { id: { notIn: pick(false) } } : { id: { in: pick(true) } };
  }

  /** Name and phone both feed the search, so a rep can find a shop by either. */
  private searchName(input: CustomerInput): string {
    return normalizeSearch(`${input.name} ${input.phone}`);
  }

  private async checkList(input: CustomerInput) {
    if (input.priceListId && !(await this.db.priceList.findFirst({ where: { id: input.priceListId, active: true } }))) throw new AppError("validation_failed", { priceListId: ["unknown_price_list"] });
  }

  async create(input: CustomerInput): Promise<CustomerDto> {
    const { branchId } = this.ctx();
    const g = await this.grants();
    if (input.creditLimit > 0 && g["customers.credit_limit"] === undefined) throw new AppError("forbidden", { creditLimit: ["no_credit_limit_permission"] });
    await this.checkList(input);
    return this.db.write(async (tx) => {
      const c = await tx.customer.create({ data: { ...input, branchId, searchName: this.searchName(input) } });
      await this.audit.record(tx, { action: "customer.create", entity: "customer", entityId: c.id, summary: c.name, after: input });
      return this.toDto(c, 0);
    });
  }

  async update(id: string, input: CustomerInput): Promise<CustomerDto> {
    const { branchId } = this.ctx();
    const g = await this.grants();
    await this.checkList(input);
    return this.db.write(async (tx) => {
      const before = await this.debts.customer(tx, id, branchId);
      if (input.creditLimit !== before.creditLimit && g["customers.credit_limit"] === undefined) throw new AppError("forbidden", { creditLimit: ["no_credit_limit_permission"] });
      const c = await tx.customer.update({ where: { id }, data: { ...input, searchName: this.searchName(input) } });
      await this.audit.record(tx, { action: "customer.update", entity: "customer", entityId: c.id, summary: c.name, before, after: input });
      return this.toDto(c, await this.debts.balance(tx, id));
    });
  }

  /** Movements that still count: a voided sale and its reversal cancel out and leave the open list. */
  private live(moves: DebtMove[]): DebtMove[] {
    const voided = new Set(moves.filter((m) => m.kind === "VOID").map((m) => m.refId));
    return moves.filter((m) => !(m.kind === "VOID" || (m.kind === "SALE" && voided.has(m.refId))));
  }

  async detail(id: string): Promise<CustomerDetailDto> {
    const { branchId } = this.ctx();
    const c = await this.debts.customer(this.db, id, branchId);
    const moves = await this.db.debtMove.findMany({ where: { customerId: id }, orderBy: { id: "asc" } });
    const open = openDebts(this.live(moves).map((m) => ({ amount: m.amount, at: m.at.toISOString(), kind: m.kind, refId: m.refId })));
    const saleIds = open.flatMap((d) => (d.kind === "SALE" && d.refId ? [d.refId] : []));
    const sales = saleIds.length ? await this.db.sale.findMany({ where: { id: { in: saleIds } }, select: { id: true, number: true } }) : [];
    const numbers = new Map(sales.map((s) => [s.id, s.number]));
    return {
      ...this.toDto(c, moves.reduce((n, m) => n + m.amount, 0)),
      openDebts: open.map((d) => ({ saleId: d.kind === "SALE" ? d.refId : null, saleNumber: d.refId ? (numbers.get(d.refId) ?? null) : null, at: d.at, amount: d.amount, open: d.open })),
    };
  }

  /** Every movement with the balance after it, newest first. */
  async statement(id: string): Promise<StatementLineDto[]> {
    const { branchId } = this.ctx();
    await this.debts.customer(this.db, id, branchId);
    const moves = await this.db.debtMove.findMany({ where: { customerId: id }, orderBy: { id: "desc" }, take: STATEMENT_ROWS });
    const refs = (type: string) => moves.flatMap((m) => (m.refType === type && m.refId ? [m.refId] : []));
    const [sales, payments] = await Promise.all([
      this.db.sale.findMany({ where: { id: { in: [...refs("sale"), ...refs("void")] } }, select: { id: true, number: true } }),
      this.db.debtPayment.findMany({ where: { id: { in: refs("debt_payment") } }, select: { id: true, number: true } }),
    ]);
    const numbers = new Map([...sales, ...payments].map((r) => [r.id, r.number]));
    let balance = await this.debts.balance(this.db, id);
    return moves.map((m) => {
      const line: StatementLineDto = { id: m.id.toString(), at: m.at.toISOString(), kind: m.kind, amount: m.amount, balance, refId: m.refId, number: m.refId ? (numbers.get(m.refId) ?? null) : null, note: m.note, actorName: m.actorName };
      balance -= m.amount;
      return line;
    });
  }

  /** The currencies the drawer takes, each with the rate frozen for this payment. */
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

  /**
   * A customer pays on account: the cash goes into the collector's drawer, change comes back out,
   * and the debt comes down by `amount`. Settled with the same money code as a sale, so paying in
   * LBP rounds the same way. Which debts it clears is derived: always the oldest first.
   */
  async collect(id: string, input: DebtPaymentInput): Promise<DebtPaymentDto> {
    const { branchId, actor } = this.ctx();
    const existing = await this.db.debtPayment.findUnique({ where: { clientRef: input.clientRef } });
    if (existing) {
      if (existing.employeeId !== actor.employeeId) throw new AppError("conflict", { clientRef: ["reused"] });
      return this.paymentDto(existing);
    }
    const { payment, customer } = await this.db.write(async (tx) => {
      const customer = await this.debts.customer(tx, id, branchId);
      const shift = await tx.shift.findFirst({ where: { employeeId: actor.employeeId, status: "OPEN", branchId } });
      if (!shift) throw new AppError("conflict", { _: ["no_open_shift"] });
      if (!(await this.rates.status(tx)).confirmedToday) throw new AppError("conflict", { _: ["rate_not_confirmed"] });
      const balance = await this.debts.balance(tx, id);
      if (input.amount > balance) throw new AppError("validation_failed", { amount: ["more_than_owed"] });

      const { base, all } = await this.pricedCurrencies(tx);
      for (const code of Object.keys(input.tendered)) if (!all.some((c) => c.code === code)) throw new AppError("validation_failed", { tendered: ["unknown_currency"] });
      const result = settle({ totalBase: input.amount, baseCode: base.code, baseMinorUnits: base.minorUnits, currencies: all, tendered: input.tendered, changeKind: input.changeKind });
      if (!result.ok) throw new AppError("validation_failed", { tendered: [result.reason] });
      const rates = Object.fromEntries(all.filter((c) => c.code !== base.code).map((c) => [c.code, c.perBaseMajor]));
      const tendered = Object.fromEntries(Object.entries(input.tendered).filter(([, n]) => n > 0));

      const number = await nextNumber(tx, "debt_payment", branchId);
      const payment = await tx.debtPayment.create({
        data: {
          branchId,
          number,
          customerId: id,
          shiftId: shift.id,
          cashPlaceId: shift.cashPlaceId,
          employeeId: actor.employeeId,
          employeeName: actor.displayName,
          amount: input.amount,
          rates,
          tendered,
          change: result.change,
          roundingMilli: roundingToMilli(result.roundingBase),
          note: input.note,
          clientRef: input.clientRef,
        },
      });
      const rateOf = (code: string) => all.find((c) => c.code === code)!.perBaseMajor;
      await this.cash.post(
        tx,
        [
          ...Object.entries(tendered).map(([currency, amount]) => ({ branchId, cashPlaceId: shift.cashPlaceId, shiftId: shift.id, currency, amount, kind: "DEBT_PAYMENT" as const, rateUsed: rateOf(currency), refType: "debt_payment", refId: payment.id, note: customer.name })),
          ...Object.entries(result.change).map(([currency, amount]) => ({ branchId, cashPlaceId: shift.cashPlaceId, shiftId: shift.id, currency, amount: -amount, kind: "CHANGE" as const, rateUsed: rateOf(currency), refType: "debt_payment", refId: payment.id })),
        ],
        { allowNegative: true },
      );
      await this.debts.post(tx, [{ branchId, customerId: id, amount: -input.amount, kind: "PAYMENT", refType: "debt_payment", refId: payment.id, note: input.note }]);
      await this.audit.record(tx, { action: "debt.collect", entity: "customer", entityId: id, summary: `Payment #${number} from ${customer.name}: ${input.amount}`, after: input });
      return { payment, customer };
    });
    this.push.toPermission(branchId, ["reports.cash"], { kind: "debt_collected", customer: customer.name, amount: await this.push.amount(payment.amount), by: actor.displayName }, actor.employeeId);
    return this.paymentDto(payment);
  }

  private async paymentDto(p: { id: string; number: number; customerId: string; at: Date; amount: number; tendered: Prisma.JsonValue; change: Prisma.JsonValue; employeeName: string; note: string }): Promise<DebtPaymentDto> {
    return {
      id: p.id,
      number: p.number,
      customerId: p.customerId,
      at: p.at.toISOString(),
      amount: p.amount,
      tendered: asRecord(p.tendered),
      change: asRecord(p.change),
      balance: await this.debts.balance(this.db, p.customerId),
      employeeName: p.employeeName,
      note: p.note,
    };
  }

  /** What they already owed before this system. Only while the account is empty, so it can't be entered twice. */
  async opening(id: string, input: OpeningDebtInput): Promise<CustomerDetailDto> {
    const { branchId } = this.ctx();
    await this.db.write(async (tx) => {
      const c = await this.debts.customer(tx, id, branchId);
      if ((await tx.debtMove.count({ where: { customerId: id } })) > 0) throw new AppError("conflict", { _: ["account_not_empty"] });
      await this.debts.post(tx, [{ branchId, customerId: id, amount: input.amount, kind: "OPENING", note: input.note }]);
      await this.audit.record(tx, { action: "debt.opening", entity: "customer", entityId: id, summary: `${c.name}: opening debt ${input.amount}`, after: input });
    });
    return this.detail(id);
  }

  /** Giving up on a debt: it leaves the balance but stays on the statement, with who and why. */
  async writeOff(id: string, input: WriteOffInput): Promise<CustomerDetailDto> {
    const { branchId } = this.ctx();
    const g = await this.grants();
    if (!withinLimit(g["debt.write_off"], input.amount)) throw new AppError("limit_exceeded");
    await this.db.write(async (tx) => {
      const c = await this.debts.customer(tx, id, branchId);
      if (input.amount > (await this.debts.balance(tx, id))) throw new AppError("validation_failed", { amount: ["more_than_owed"] });
      await this.debts.post(tx, [{ branchId, customerId: id, amount: -input.amount, kind: "WRITE_OFF", note: input.reason }]);
      await this.audit.record(tx, { action: "debt.write_off", entity: "customer", entityId: id, summary: `${c.name}: wrote off ${input.amount} (${input.reason})`, after: input });
    });
    return this.detail(id);
  }

  /** Who owes what and for how long, biggest debts first. */
  async receivables(): Promise<ReceivableRowDto[]> {
    const { branchId } = this.ctx();
    const moves = await this.db.debtMove.findMany({ where: { branchId }, orderBy: { id: "asc" } });
    const byCustomer = new Map<string, DebtMove[]>();
    for (const m of moves) byCustomer.set(m.customerId, [...(byCustomer.get(m.customerId) ?? []), m]);
    const customers = await this.db.customer.findMany({ where: { id: { in: [...byCustomer.keys()] } } });
    const now = new Date();
    const rows: ReceivableRowDto[] = [];
    for (const c of customers) {
      const list = byCustomer.get(c.id)!;
      const balance = list.reduce((n, m) => n + m.amount, 0);
      if (balance <= 0) continue;
      const open = openDebts(this.live(list).map((m) => ({ amount: m.amount, at: m.at.toISOString() })));
      const lastPayment = list.filter((m) => m.kind === "PAYMENT").at(-1);
      rows.push({ customerId: c.id, name: c.name, phone: c.phone, creditLimit: c.creditLimit, balance, ...ageDebts(open, now), lastPaymentAt: lastPayment?.at.toISOString() ?? null });
    }
    return rows.sort((a, b) => b.balance - a.balance);
  }
}
