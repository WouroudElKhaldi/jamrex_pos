import { Injectable } from "@nestjs/common";
import type { CashPlace, Income } from "@prisma/client";
import type {
  CashPlaceDto,
  CashPlaceInput,
  CashStatementDto,
  CashTransferDto,
  CashTransfersQuery,
  IncomeCategoryDto,
  IncomeCategoryInput,
  IncomeDto,
  IncomeInput,
  IncomeQuery,
  OpeningBalanceInput,
  StatementQuery,
} from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { nextNumber } from "../../core/numbering";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { RatesService, localDay } from "../rates/rates.service";
import { CashLedger } from "./cash.ledger";
import { dayAfter, dayStart } from "./cash.service";

const STATEMENT_ROWS = 2000;

/**
 * The back-office side of money: income from any source, the places money sits in (drawers,
 * safe, bank, wallets, owner) with their opening balances, transfer history and statements.
 * Everything still goes through the append-only cash ledger.
 */
@Injectable()
export class FinanceService {
  constructor(
    private readonly db: PrismaService,
    private readonly ledger: CashLedger,
    private readonly rates: RatesService,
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

  /** Balances, statements and everyone's records: the safe keeper or someone with cash reports. */
  private async canSeeBooks(): Promise<boolean> {
    const g = await this.grants();
    return !!(g["cash.safe"] || g["reports.cash"]);
  }

  private async ownPlace(id: string, branchId: string, opts: { activeOnly?: boolean } = {}): Promise<CashPlace> {
    const p = await this.db.cashPlace.findUnique({ where: { id } });
    if (!p || p.branchId !== branchId || (opts.activeOnly && !p.active)) throw new AppError("validation_failed", { cashPlaceId: ["unknown_cash_place"] });
    return p;
  }

  private range(q: { from?: string; to?: string }) {
    return q.from || q.to ? { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } : undefined;
  }

  // ───────────── places ─────────────

  savePlace(id: string | null, input: CashPlaceInput): Promise<CashPlaceDto> {
    const { branchId } = this.ctx();
    return this.db.write(async (tx) => {
      const before = id ? await tx.cashPlace.findUnique({ where: { id } }) : null;
      if (id && (!before || before.branchId !== branchId)) throw new AppError("not_found");
      // a place that has held money keeps its kind: a drawer's history must stay a drawer's
      if (before && before.kind !== input.kind && (await tx.cashMove.count({ where: { cashPlaceId: before.id } })) > 0)
        throw new AppError("conflict", { kind: ["place_has_history"] });
      if (before?.active && !input.active && (await tx.shift.count({ where: { cashPlaceId: before.id, status: "OPEN" } })) > 0)
        throw new AppError("conflict", { active: ["drawer_in_use"] });
      const p = id ? await tx.cashPlace.update({ where: { id }, data: input }) : await tx.cashPlace.create({ data: { ...input, branchId } });
      await this.audit.record(tx, { action: id ? "cash_place.update" : "cash_place.create", entity: "cash_place", entityId: p.id, summary: p.nameEn, before, after: input });
      return { id: p.id, branchId: p.branchId, kind: p.kind, nameAr: p.nameAr, nameEn: p.nameEn, active: p.active };
    });
  }

  /**
   * What a place held before the system started counting. Once per place and currency, before any
   * movement in it. Drawers have no opening balance: they are counted when a shift opens.
   */
  async opening(placeId: string, input: OpeningBalanceInput): Promise<void> {
    const { branchId } = this.ctx();
    const place = await this.ownPlace(placeId, branchId, { activeOnly: true });
    if (place.kind === "DRAWER") throw new AppError("validation_failed", { cashPlaceId: ["drawer_counted_at_open"] });
    await this.db.write(async (tx) => {
      if ((await tx.cashMove.count({ where: { cashPlaceId: place.id, currency: input.currency } })) > 0)
        throw new AppError("conflict", { currency: ["place_has_history"] });
      if (input.amount === 0) return;
      const rate = await this.rates.rateFor(input.currency, tx);
      await this.ledger.post(tx, [{ branchId, cashPlaceId: place.id, currency: input.currency, amount: input.amount, kind: "OPENING", rateUsed: rate, refType: "opening", refId: place.id, note: input.note }]);
      await this.audit.record(tx, { action: "cash.opening", entity: "cash_place", entityId: place.id, summary: `${input.amount} ${input.currency}: ${place.nameEn}`, after: input });
    });
  }

  // ───────────── income ─────────────

  async incomeCategories(): Promise<IncomeCategoryDto[]> {
    const rows = await this.db.incomeCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] });
    return rows.map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, sortOrder: c.sortOrder, active: c.active }));
  }

  saveIncomeCategory(id: string | null, input: IncomeCategoryInput): Promise<IncomeCategoryDto> {
    return this.db.write(async (tx) => {
      const c = id ? await tx.incomeCategory.update({ where: { id }, data: input }) : await tx.incomeCategory.create({ data: input });
      await this.audit.record(tx, { action: id ? "income_category.update" : "income_category.create", entity: "income_category", entityId: c.id, after: input });
      return { id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, sortOrder: c.sortOrder, active: c.active };
    });
  }

  private incomeDto(i: Income): IncomeDto {
    return {
      id: i.id,
      number: i.number,
      categoryId: i.categoryId,
      currency: i.currency,
      amount: Number(i.amount),
      cashPlaceId: i.cashPlaceId,
      payer: i.payer,
      receivedAt: i.receivedAt.toISOString(),
      note: i.note,
      actorName: i.actorName,
      at: i.at.toISOString(),
    };
  }

  /** Without the books rights, people see only what they recorded themselves. */
  async income(q: IncomeQuery): Promise<IncomeDto[]> {
    const { branchId, actor } = this.ctx();
    const all = await this.canSeeBooks();
    const receivedAt = this.range(q);
    const rows = await this.db.income.findMany({
      where: {
        branchId,
        ...(all ? {} : { actorId: actor.employeeId }),
        ...(q.categoryId ? { categoryId: q.categoryId } : {}),
        ...(q.cashPlaceId ? { cashPlaceId: q.cashPlaceId } : {}),
        ...(receivedAt ? { receivedAt } : {}),
      },
      orderBy: [{ receivedAt: "desc" }, { number: "desc" }],
      take: 500,
    });
    return rows.map((i) => this.incomeDto(i));
  }

  /**
   * Money received from anywhere into anywhere: my own drawer (needs an open shift), the safe
   * (cash.safe), or bank / wallet / owner / head office (cash.pay_other). Non-cash places may be
   * dated in the past, like payments.
   */
  async receive(input: IncomeInput): Promise<IncomeDto> {
    const { branchId, actor } = this.ctx();
    const g = await this.grants();
    const id = await this.db.write(async (tx) => {
      const category = await tx.incomeCategory.findUnique({ where: { id: input.categoryId } });
      if (!category || !category.active) throw new AppError("validation_failed", { categoryId: ["unknown_category"] });
      const shift = await tx.shift.findFirst({ where: { employeeId: actor.employeeId, status: "OPEN" } });
      const placeId = input.cashPlaceId ?? shift?.cashPlaceId;
      if (!placeId) throw new AppError("validation_failed", { cashPlaceId: ["no_open_shift"] });
      const place = await tx.cashPlace.findUnique({ where: { id: placeId } });
      if (!place || !place.active || place.branchId !== branchId) throw new AppError("validation_failed", { cashPlaceId: ["unknown_cash_place"] });
      const allowed = place.kind === "DRAWER" ? place.id === shift?.cashPlaceId : place.kind === "SAFE" ? !!g["cash.safe"] : !!g["cash.pay_other"];
      if (!allowed) throw new AppError("forbidden", { cashPlaceId: [place.kind === "DRAWER" ? "not_your_drawer" : "source_permission"] });

      const counted = place.kind === "DRAWER" || place.kind === "SAFE";
      const receivedAt = this.dated(input.receivedOn, counted);
      const rate = await this.rates.rateFor(input.currency, tx);
      const number = await nextNumber(tx, "income", branchId);
      const i = await tx.income.create({
        data: {
          branchId,
          number,
          categoryId: category.id,
          currency: input.currency,
          amount: BigInt(input.amount),
          rateUsed: rate,
          cashPlaceId: place.id,
          shiftId: place.kind === "DRAWER" ? shift!.id : null,
          payer: input.payer,
          receivedAt,
          note: input.note,
          actorId: actor.employeeId,
          actorName: actor.displayName,
        },
      });
      await this.ledger.post(tx, [
        { branchId, cashPlaceId: place.id, shiftId: i.shiftId, currency: input.currency, amount: input.amount, kind: "OTHER_INCOME", rateUsed: rate, refType: "income", refId: i.id, note: input.note },
      ]);
      await this.audit.record(tx, { action: "income.create", entity: "income", entityId: i.id, summary: `#${number} ${category.nameEn}: ${input.amount} ${input.currency} into ${place.nameEn}`, after: input });
      return i.id;
    });
    return this.incomeDto(await this.db.income.findUniqueOrThrow({ where: { id } }));
  }

  /** Cash in a drawer or the safe arrives now. Other money may be dated up to a year back, never ahead. */
  private dated(day: string | undefined, counted: boolean): Date {
    if (!day || counted) return new Date();
    const d = dayStart(day);
    const today = dayStart(localDay(new Date()));
    if (Number.isNaN(d.getTime()) || d.getTime() > today.getTime()) throw new AppError("validation_failed", { receivedOn: ["date_in_future"] });
    if (today.getTime() - d.getTime() > 366 * 86_400_000) throw new AppError("validation_failed", { receivedOn: ["date_too_old"] });
    return new Date(d.getTime() + 12 * 3_600_000);
  }

  // ───────────── transfers and statements ─────────────

  /** Money moved between places, newest first: the two halves of each transfer joined back up. */
  async transfers(q: CashTransfersQuery): Promise<CashTransferDto[]> {
    const { branchId } = this.ctx();
    if (!(await this.canSeeBooks()) && !(await this.grants())["cash.transfer"]) throw new AppError("forbidden");
    const at = this.range(q);
    const rows = await this.db.cashMove.findMany({
      where: { branchId, kind: "TRANSFER", ...(at ? { at } : {}) },
      orderBy: { id: "desc" },
      take: 1000,
    });
    const groups = new Map<string, typeof rows>();
    for (const m of rows) {
      const key = m.groupId ?? m.id.toString();
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
    return [...groups.entries()].flatMap(([groupId, ms]) => {
      const out = ms.find((m) => m.amount < 0n);
      const into = ms.find((m) => m.amount > 0n);
      if (!out || !into) return [];
      return [{ groupId, at: out.at.toISOString(), currency: out.currency, amount: Number(into.amount), fromPlaceId: out.cashPlaceId, toPlaceId: into.cashPlaceId, note: out.note, actorName: out.actorName }];
    });
  }

  /** Every movement of one place in one currency over a period, with the running balance. */
  async statement(placeId: string, q: StatementQuery): Promise<CashStatementDto> {
    const { branchId } = this.ctx();
    if (!(await this.canSeeBooks())) throw new AppError("forbidden");
    const place = await this.ownPlace(placeId, branchId);
    const from = q.from ? dayStart(q.from) : undefined;
    const to = q.to ? dayAfter(q.to) : undefined;
    const before = from ? await this.db.cashMove.aggregate({ where: { cashPlaceId: place.id, currency: q.currency, at: { lt: from } }, _sum: { amount: true } }) : null;
    const moves = await this.db.cashMove.findMany({
      where: { cashPlaceId: place.id, currency: q.currency, ...(from || to ? { at: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}) },
      orderBy: { id: "desc" },
      take: STATEMENT_ROWS + 1,
    });
    const truncated = moves.length > STATEMENT_ROWS;
    const kept = moves.slice(0, STATEMENT_ROWS).reverse();
    // when cut, the opening balance is everything before the oldest row we return
    let balance = truncated
      ? Number((await this.db.cashMove.aggregate({ where: { cashPlaceId: place.id, currency: q.currency, id: { lt: kept[0]!.id } }, _sum: { amount: true } }))._sum.amount ?? 0n)
      : Number(before?._sum.amount ?? 0n);
    const opening = balance;
    let moneyIn = 0;
    let moneyOut = 0;
    const rows = kept.map((m) => {
      const amount = Number(m.amount);
      balance += amount;
      if (amount >= 0) moneyIn += amount;
      else moneyOut -= amount;
      return { id: m.id.toString(), at: m.at.toISOString(), kind: m.kind, amount, balance, note: m.note, actorName: m.actorName, refType: m.refType, refId: m.refId };
    });
    return { placeId: place.id, currency: q.currency, opening, closing: balance, moneyIn, moneyOut, rows: rows.reverse(), truncated };
  }
}
