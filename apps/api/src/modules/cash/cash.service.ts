import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { CashPlace, Expense, ExpenseReview, Shift } from "@prisma/client";
import type { EffectivePermissions } from "@pos/shared";
import {
  Fraction,
  shiftExpected,
  withinLimit,
  type CashPlaceDto,
  type CashTransferInput,
  type CloseShiftInput,
  type DrawerCountInput,
  type ExpenseCategoryDto,
  type ExpenseCategoryInput,
  type ExpenseDto,
  type ExpenseInput,
  type ExpenseQuery,
  type MoneyReportDto,
  type MoneyTotals,
  type OpenShiftInput,
  type OtherIncomeInput,
  type ReportPeriod,
  type ReviewInput,
  type ShiftCurrencySummary,
  type ShiftDto,
} from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { nextNumber } from "../../core/numbering";
import { PrismaService, type Tx } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { PushService } from "../push/push.service";
import { RatesService, localDay } from "../rates/rates.service";
import { SupplierLedger } from "../suppliers/supplier.ledger";
import { CashLedger } from "./cash.ledger";

type Summary = Omit<ShiftCurrencySummary, "expected">;
const EMPTY: Summary = { opening: 0, sales: 0, change: 0, refunds: 0, expenses: 0, otherIncome: 0, debtPayments: 0, transfersIn: 0, transfersOut: 0, countDiff: 0 };

@Injectable()
export class CashService {
  constructor(
    private readonly db: PrismaService,
    private readonly ledger: CashLedger,
    private readonly rates: RatesService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly push: PushService,
    private readonly suppliers: SupplierLedger,
  ) {}

  // ───────────── helpers ─────────────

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

  private async place(tx: Tx, id: string, branchId: string): Promise<CashPlace> {
    const p = await tx.cashPlace.findUnique({ where: { id } });
    if (!p || !p.active || p.branchId !== branchId) throw new AppError("validation_failed", { cashPlaceId: ["unknown_cash_place"] });
    return p;
  }

  private async activeCurrencies(tx: Tx): Promise<string[]> {
    return (await tx.currency.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } })).map((c) => c.code);
  }

  /** Every accepted currency must be counted: a missing count would silently hide a shortfall. */
  private async assertAllCounted(tx: Tx, counts: DrawerCountInput[]): Promise<void> {
    const need = await this.activeCurrencies(tx);
    const got = new Set(counts.map((c) => c.currency));
    if (need.some((c) => !got.has(c)) || counts.some((c) => !need.includes(c.currency)))
      throw new AppError("validation_failed", { counts: ["count_every_currency"] });
  }

  /** The open shift of the person making the request, if any. */
  private async myOpenShift(tx: Tx = this.db): Promise<Shift | null> {
    const { actor } = this.ctx();
    return tx.shift.findFirst({ where: { employeeId: actor.employeeId, status: "OPEN" } });
  }

  // ───────────── places ─────────────

  async places(): Promise<CashPlaceDto[]> {
    const { branchId } = this.ctx();
    const g = await this.grants();
    const showBalances = !!(g["cash.safe"] || g["reports.cash"]);
    const rows = await this.db.cashPlace.findMany({ where: { branchId }, orderBy: [{ kind: "asc" }, { nameEn: "asc" }] });
    return Promise.all(
      rows.map(async (p) => ({
        id: p.id,
        branchId: p.branchId,
        kind: p.kind,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        active: p.active,
        ...(showBalances ? { balances: await this.ledger.balances(this.db, p.id) } : {}),
      })),
    );
  }

  // ───────────── shifts ─────────────

  /**
   * A shift's money, per currency, from the ledger. `expected` is the drawer's balance; it's
   * returned only to people allowed to see it before counting (a blind close), and always once
   * the shift is closed.
   */
  private async shiftDto(s: Shift, tx: Tx = this.db): Promise<ShiftDto> {
    const g = await this.grants();
    const seeExpected = s.status === "CLOSED" || !!g["drawer.see_expected"];
    const moves = await tx.cashMove.groupBy({ by: ["currency", "kind", "refType"], where: { shiftId: s.id }, _sum: { amount: true } });
    const counts = await tx.drawerCount.findMany({ where: { shiftId: s.id } });
    const currencies = [...new Set([...(await this.activeCurrencies(tx)), ...moves.map((m) => m.currency)])];

    const summary: ShiftDto["summary"] = {};
    for (const cur of currencies) {
      const sum: Summary = { ...EMPTY, opening: Number(counts.find((c) => c.stage === "OPEN" && c.currency === cur)?.counted ?? 0n) };
      for (const m of moves.filter((x) => x.currency === cur)) {
        const n = Number(m._sum.amount ?? 0n);
        if (m.kind === "SALE") sum.sales += n;
        else if (m.kind === "CHANGE") sum.change += n;
        else if (m.kind === "REFUND") sum.refunds += n;
        else if (m.kind === "EXPENSE") sum.expenses += n;
        else if (m.kind === "OTHER_INCOME") sum.otherIncome += n;
        else if (m.kind === "DEBT_PAYMENT") sum.debtPayments += n;
        else if (m.kind === "TRANSFER" && n >= 0) sum.transfersIn += n;
        else if (m.kind === "TRANSFER") sum.transfersOut += n;
        // the opening correction is already inside `opening`; the closing one isn't part of the shift's takings
        else if (m.kind === "COUNT_DIFF" && m.refType === "shift_open") continue;
        else if (m.kind === "COUNT_DIFF" && m.refType === "shift_close") continue;
        else sum.countDiff += n;
      }
      summary[cur] = { ...sum, expected: seeExpected ? shiftExpected(sum) : null };
    }

    const closeCounts = counts.filter((c) => c.stage === "CLOSE");
    return {
      id: s.id,
      number: s.number,
      cashPlaceId: s.cashPlaceId,
      employeeId: s.employeeId,
      employeeName: s.employeeName,
      status: s.status,
      openedAt: s.openedAt.toISOString(),
      closedAt: s.closedAt?.toISOString() ?? null,
      closedByName: s.closedByName,
      summary,
      closing:
        s.status === "CLOSED"
          ? closeCounts.map((c) => ({ currency: c.currency, counted: Number(c.counted), expected: Number(c.expected), variance: Number(c.counted - c.expected) }))
          : null,
    };
  }

  async current(): Promise<ShiftDto | null> {
    const s = await this.myOpenShift();
    return s ? this.shiftDto(s) : null;
  }

  async shifts(): Promise<ShiftDto[]> {
    const { branchId, actor } = this.ctx();
    const g = await this.grants();
    const all = g["drawer.close"]?.scope !== "OWN" || !!g["reports.cash"];
    const rows = await this.db.shift.findMany({
      where: { branchId, ...(all ? {} : { employeeId: actor.employeeId }) },
      orderBy: { openedAt: "desc" },
      take: 50,
    });
    return Promise.all(rows.map((s) => this.shiftDto(s)));
  }

  /**
   * Opening a shift: the cashier counts the drawer. If the count differs from the books, the
   * difference is recorded straight away, so this shift starts from the real cash and any gap
   * stays with the previous shift, where it happened.
   */
  async open(input: OpenShiftInput): Promise<ShiftDto> {
    const { branchId, actor } = this.ctx();
    const id = await this.db.write(async (tx) => {
      const drawer = await this.place(tx, input.cashPlaceId, branchId);
      if (drawer.kind !== "DRAWER") throw new AppError("validation_failed", { cashPlaceId: ["not_a_drawer"] });
      await this.assertAllCounted(tx, input.counts);
      if (await tx.shift.findFirst({ where: { cashPlaceId: drawer.id, status: "OPEN" } })) throw new AppError("conflict", { cashPlaceId: ["drawer_in_use"] });
      if (await tx.shift.findFirst({ where: { employeeId: actor.employeeId, status: "OPEN" } })) throw new AppError("conflict", { _: ["shift_already_open"] });

      const number = await nextNumber(tx, "shift", branchId);
      const shift = await tx.shift.create({ data: { branchId, number, cashPlaceId: drawer.id, employeeId: actor.employeeId, employeeName: actor.displayName } });
      for (const c of input.counts) {
        const expected = await this.ledger.balance(tx, drawer.id, c.currency);
        await tx.drawerCount.create({
          data: { shiftId: shift.id, stage: "OPEN", currency: c.currency, counted: BigInt(c.counted), expected: BigInt(expected), denominations: c.denominations ?? undefined, actorId: actor.employeeId, actorName: actor.displayName },
        });
        if (c.counted !== expected)
          await this.ledger.post(tx, [{ branchId, cashPlaceId: drawer.id, shiftId: shift.id, currency: c.currency, amount: c.counted - expected, kind: "COUNT_DIFF", rateUsed: await this.rates.rateFor(c.currency, tx), refType: "shift_open", refId: shift.id }], { allowNegative: true });
      }
      await this.audit.record(tx, { action: "shift.open", entity: "shift", entityId: shift.id, summary: `Shift #${number} on ${drawer.nameEn}`, after: input.counts });
      return shift.id;
    });
    return this.shiftDto(await this.db.shift.findUniqueOrThrow({ where: { id } }));
  }

  /**
   * Blind close: the cashier submits the count without seeing what's expected. The variance is
   * recorded whether or not it's zero, and a correction makes the books match the real cash.
   * The cashier sees the result only after submitting.
   */
  async close(shiftId: string, input: CloseShiftInput): Promise<ShiftDto> {
    const { branchId, actor } = this.ctx();
    const g = await this.grants();
    const differences = await this.db.write(async (tx) => {
      const s = await tx.shift.findUnique({ where: { id: shiftId } });
      if (!s || s.branchId !== branchId) throw new AppError("not_found");
      if (s.status !== "OPEN") throw new AppError("conflict", { _: ["shift_closed"] });
      if (s.employeeId !== actor.employeeId && g["drawer.close"]?.scope === "OWN") throw new AppError("forbidden", { _: ["own_shift_only"] });
      await this.assertAllCounted(tx, input.counts);

      const variances: Record<string, number> = {};
      for (const c of input.counts) {
        const expected = await this.ledger.balance(tx, s.cashPlaceId, c.currency);
        variances[c.currency] = c.counted - expected;
        await tx.drawerCount.create({
          data: { shiftId: s.id, stage: "CLOSE", currency: c.currency, counted: BigInt(c.counted), expected: BigInt(expected), denominations: c.denominations ?? undefined, actorId: actor.employeeId, actorName: actor.displayName },
        });
        if (c.counted !== expected)
          await this.ledger.post(tx, [{ branchId, cashPlaceId: s.cashPlaceId, shiftId: s.id, currency: c.currency, amount: c.counted - expected, kind: "COUNT_DIFF", rateUsed: await this.rates.rateFor(c.currency, tx), refType: "shift_close", refId: s.id }], { allowNegative: true });
      }
      await tx.shift.update({ where: { id: s.id }, data: { status: "CLOSED", closedAt: new Date(), closedById: actor.employeeId, closedByName: actor.displayName } });
      await this.audit.record(tx, { action: "shift.close", entity: "shift", entityId: s.id, summary: `Shift #${s.number} closed · ${Object.entries(variances).map(([c, v]) => `${c} ${v >= 0 ? "+" : ""}${v}`).join(" ")}`, after: { counts: input.counts, variances } });
      return Object.entries(variances).filter(([, v]) => v !== 0);
    });
    if (differences.length)
      this.push.toPermission(branchId, ["reports.cash"], { kind: "drawer_difference", by: actor.displayName, detail: differences.map(([c, v]) => `${c} ${v > 0 ? "+" : ""}${v}`).join(" · ") }, actor.employeeId);
    return this.shiftDto(await this.db.shift.findUniqueOrThrow({ where: { id: shiftId } }));
  }

  // ───────────── expenses ─────────────

  private expenseDto(e: Expense & { reviews: ExpenseReview[] }): ExpenseDto {
    const reviews = [...e.reviews].sort((a, b) => Number(b.id - a.id));
    return {
      id: e.id,
      number: e.number,
      categoryId: e.categoryId,
      currency: e.currency,
      amount: Number(e.amount),
      cashPlaceId: e.cashPlaceId,
      shiftId: e.shiftId,
      kind: e.kind,
      payee: e.payee,
      supplierId: e.supplierId,
      paidAt: e.paidAt.toISOString(),
      note: e.note,
      actorName: e.actorName,
      mine: e.actorId === RequestContextStore.get().actor?.employeeId,
      at: e.at.toISOString(),
      status: reviews[0]?.decision ?? "PENDING",
      reviews: reviews.map((r) => ({ decision: r.decision, note: r.note, actorName: r.actorName, at: r.at.toISOString() })),
    };
  }

  /** People with review rights see the branch's expenses; everyone else sees their own. */
  async expenses(q: ExpenseQuery): Promise<ExpenseDto[]> {
    const { branchId, actor } = this.ctx();
    const g = await this.grants();
    const rows = await this.db.expense.findMany({
      where: {
        branchId,
        ...(g["cash.expense_approve"] || g["reports.cash"] ? {} : { actorId: actor.employeeId }),
        ...(q.categoryId ? { categoryId: q.categoryId } : {}),
        ...(q.cashPlaceId ? { cashPlaceId: q.cashPlaceId } : {}),
        ...(q.kind ? { kind: q.kind } : {}),
        ...(q.from || q.to ? { paidAt: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } } : {}),
      },
      include: { reviews: true },
      orderBy: [{ paidAt: "desc" }, { number: "desc" }],
      take: 500,
    });
    const all = rows.map((e) => this.expenseDto(e));
    return q.status ? all.filter((e) => e.status === q.status) : all;
  }

  /**
   * Recording money paid out, from wherever it came from:
   *  - my drawer or the safe: physical cash, leaves now (the drawer close will expect it gone);
   *  - head office, bank, wallet (Whish/OMT) or the owner's pocket: tracked, never counted, and
   *    may be dated in the past ("paid the rent last Tuesday by bank transfer").
   * Payments for goods are recorded the same way but kept apart from expenses: they became stock.
   * The person's limit is checked in the base currency at today's rate.
   */
  async expense(input: ExpenseInput): Promise<ExpenseDto> {
    const { branchId, actor } = this.ctx();
    const g = await this.grants();
    const id = await this.db.write(async (tx) => {
      const category = await tx.expenseCategory.findUnique({ where: { id: input.categoryId } });
      if (!category || !category.active) throw new AppError("validation_failed", { categoryId: ["unknown_category"] });
      if (category.kind === "GOODS" && !g["supplier.pay"]) throw new AppError("forbidden", { categoryId: ["goods_permission"] });
      if (input.supplierId && category.kind !== "GOODS") throw new AppError("validation_failed", { categoryId: ["supplier_needs_goods"] });
      const supplier = input.supplierId ? await this.suppliers.supplier(tx, input.supplierId, branchId) : null;

      const shift = await this.myOpenShift(tx);
      const placeId = input.cashPlaceId ?? shift?.cashPlaceId;
      if (!placeId) throw new AppError("validation_failed", { cashPlaceId: ["no_open_shift"] });
      const place = await this.place(tx, placeId, branchId);
      this.assertCanPayFrom(place, shift, g);

      const counted = place.kind === "DRAWER" || place.kind === "SAFE";
      const paidAt = this.paidAt(input.paidOn, counted);

      const rate = await this.rates.rateFor(input.currency, tx);
      const base = await tx.currency.findFirstOrThrow({ where: { isBase: true } });
      const inBase = Number(Fraction.of(input.amount).mul(Fraction.of(10 ** base.minorUnits, rate)).ceil());
      if (!withinLimit(g["cash.expense"], inBase)) throw new AppError("limit_exceeded");
      if (category.kind === "GOODS" && !withinLimit(g["supplier.pay"], inBase)) throw new AppError("limit_exceeded");

      const number = await nextNumber(tx, "expense", branchId);
      const e = await tx.expense.create({
        data: {
          branchId,
          number,
          categoryId: category.id,
          kind: category.kind,
          currency: input.currency,
          amount: BigInt(input.amount),
          rateUsed: rate,
          cashPlaceId: place.id,
          shiftId: place.kind === "DRAWER" ? shift!.id : null,
          payee: input.payee || supplier?.name || "",
          supplierId: supplier?.id ?? null,
          paidAt,
          note: input.note,
          actorId: actor.employeeId,
          actorName: actor.displayName,
        },
      });
      await this.ledger.post(
        tx,
        [
          {
            branchId,
            cashPlaceId: place.id,
            shiftId: e.shiftId,
            currency: input.currency,
            amount: -input.amount,
            kind: category.kind === "GOODS" ? "SUPPLIER_PAYMENT" : "EXPENSE",
            rateUsed: rate,
            refType: "expense",
            refId: e.id,
            note: input.note,
          },
        ],
        { allowNegative: true },
      );
      if (supplier) {
        // what we owe is kept in the base currency, at the rate of this payment
        const off = Number(Fraction.of(input.amount).mul(Fraction.of(10 ** base.minorUnits, rate)).round());
        await this.suppliers.post(tx, [{ branchId, supplierId: supplier.id, amount: -off, kind: "PAYMENT", refType: "expense", refId: e.id, note: input.note }]);
      }
      await this.audit.record(tx, {
        action: "expense.create",
        entity: "expense",
        entityId: e.id,
        summary: `#${number} ${category.nameEn}: ${input.amount} ${input.currency} from ${place.nameEn}`,
        after: input,
      });
      return e.id;
    });
    return this.expenseDto(await this.db.expense.findUniqueOrThrow({ where: { id }, include: { reviews: true } }));
  }

  /** Who may pay from where. A drawer only by the person running it. */
  private assertCanPayFrom(place: CashPlace, shift: Shift | null, g: EffectivePermissions): void {
    const allowed: Record<CashPlace["kind"], boolean> = {
      DRAWER: place.id === shift?.cashPlaceId,
      SAFE: !!g["cash.safe"],
      HEAD_OFFICE: !!g["cash.head_office"],
      BANK: !!g["cash.pay_other"],
      WALLET: !!g["cash.pay_other"],
      OWNER: !!g["cash.pay_other"],
    };
    if (!allowed[place.kind]) throw new AppError("forbidden", { cashPlaceId: [place.kind === "DRAWER" ? "not_your_drawer" : "source_permission"] });
  }

  /** Cash in a drawer or the safe leaves now. Other payments may be dated up to a year back, never ahead. */
  private paidAt(paidOn: string | undefined, counted: boolean): Date {
    if (!paidOn || counted) return new Date();
    const d = dayStart(paidOn);
    const today = dayStart(localDay(new Date()));
    if (Number.isNaN(d.getTime()) || d.getTime() > today.getTime()) throw new AppError("validation_failed", { paidOn: ["date_in_future"] });
    if (today.getTime() - d.getTime() > 366 * 86_400_000) throw new AppError("validation_failed", { paidOn: ["date_too_old"] });
    return new Date(d.getTime() + 12 * 3_600_000); // midday: stays on the same calendar day
  }

  /** Approve, reject or question. Nobody reviews their own expense, except the owner. */
  async review(expenseId: string, input: ReviewInput): Promise<ExpenseDto> {
    const { branchId, actor } = this.ctx();
    await this.db.write(async (tx) => {
      const e = await tx.expense.findUnique({ where: { id: expenseId } });
      if (!e || e.branchId !== branchId) throw new AppError("not_found");
      if (e.actorId === actor.employeeId && !actor.isOwner) throw new AppError("forbidden", { _: ["cannot_review_own"] });
      await tx.expenseReview.create({ data: { expenseId, decision: input.decision, note: input.note, actorId: actor.employeeId, actorName: actor.displayName } });
      await this.audit.record(tx, { action: `expense.${input.decision.toLowerCase()}`, entity: "expense", entityId: expenseId, summary: `#${e.number} ${input.decision}${input.note ? `: ${input.note}` : ""}` });
    });
    return this.expenseDto(await this.db.expense.findUniqueOrThrow({ where: { id: expenseId }, include: { reviews: true } }));
  }

  async categories(): Promise<ExpenseCategoryDto[]> {
    const rows = await this.db.expenseCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] });
    return rows.map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, kind: c.kind, sortOrder: c.sortOrder, active: c.active }));
  }

  saveCategory(id: string | null, input: ExpenseCategoryInput): Promise<ExpenseCategoryDto> {
    return this.db.write(async (tx) => {
      const c = id ? await tx.expenseCategory.update({ where: { id }, data: input }) : await tx.expenseCategory.create({ data: input });
      await this.audit.record(tx, { action: id ? "expense_category.update" : "expense_category.create", entity: "expense_category", entityId: c.id, after: input });
      return { id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, kind: c.kind, sortOrder: c.sortOrder, active: c.active };
    });
  }

  // ───────────── transfers and other income ─────────────

  /**
   * Cash moving between places: takings from a drawer to the safe («تسليم الغلّة»), the safe
   * topping up a drawer, or the safe sending cash to head office. Net zero for the branch except
   * head office, which leaves it.
   */
  async transfer(input: CashTransferInput): Promise<void> {
    const { branchId } = this.ctx();
    const g = await this.grants();
    await this.db.write(async (tx) => {
      const from = await this.place(tx, input.fromPlaceId, branchId);
      const to = await this.place(tx, input.toPlaceId, branchId);
      if (from.kind === "HEAD_OFFICE") throw new AppError("validation_failed", { fromPlaceId: ["head_office_source"] });
      const shift = await this.myOpenShift(tx);
      if (from.kind === "DRAWER" && from.id !== shift?.cashPlaceId && !g["cash.safe"]) throw new AppError("forbidden", { fromPlaceId: ["not_your_drawer"] });
      if (from.kind === "DRAWER" && !g["cash.transfer"] && !g["cash.safe"]) throw new AppError("forbidden");
      if (from.kind === "SAFE" && !g["cash.safe"]) throw new AppError("forbidden", { fromPlaceId: ["safe_permission"] });
      // bank, wallet and owner money moves only with both the safe and the other-sources rights
      if ((from.kind === "BANK" || from.kind === "WALLET" || from.kind === "OWNER") && !(g["cash.safe"] && g["cash.pay_other"]))
        throw new AppError("forbidden", { fromPlaceId: ["source_permission"] });
      // without the safe right, a drawer's takings can only go to the safe (the hand-over)
      if (from.kind === "DRAWER" && !g["cash.safe"] && to.kind !== "SAFE") throw new AppError("forbidden", { toPlaceId: ["safe_only"] });
      if (to.kind === "HEAD_OFFICE" && !g["cash.head_office"]) throw new AppError("forbidden", { toPlaceId: ["head_office_permission"] });

      const rate = await this.rates.rateFor(input.currency, tx);
      const groupId = randomUUID();
      const shiftOf = async (p: CashPlace) => (p.kind === "DRAWER" ? ((await tx.shift.findFirst({ where: { cashPlaceId: p.id, status: "OPEN" } }))?.id ?? null) : null);
      await this.ledger.post(tx, [
        { branchId, cashPlaceId: from.id, shiftId: await shiftOf(from), currency: input.currency, amount: -input.amount, kind: "TRANSFER", rateUsed: rate, groupId, note: input.note, refType: "transfer", refId: groupId },
        { branchId, cashPlaceId: to.id, shiftId: await shiftOf(to), currency: input.currency, amount: input.amount, kind: "TRANSFER", rateUsed: rate, groupId, note: input.note, refType: "transfer", refId: groupId },
      ]);
      await this.audit.record(tx, { action: "cash.transfer", entity: "cash_place", entityId: from.id, summary: `${input.amount} ${input.currency}: ${from.nameEn} → ${to.nameEn}`, after: input });
    });
  }

  /** Money in that isn't a sale (e.g. selling empty cartons). Goes into my open drawer. */
  async otherIncome(input: OtherIncomeInput): Promise<void> {
    const { branchId } = this.ctx();
    await this.db.write(async (tx) => {
      const shift = await this.myOpenShift(tx);
      if (!shift) throw new AppError("validation_failed", { _: ["no_open_shift"] });
      const rate = await this.rates.rateFor(input.currency, tx);
      const { actor } = this.ctx();
      // a proper income record (no category), so it shows in the income list like any other
      const number = await nextNumber(tx, "income", branchId);
      const income = await tx.income.create({
        data: { branchId, number, currency: input.currency, amount: BigInt(input.amount), rateUsed: rate, cashPlaceId: shift.cashPlaceId, shiftId: shift.id, note: input.note, actorId: actor.employeeId, actorName: actor.displayName },
      });
      await this.ledger.post(tx, [{ branchId, cashPlaceId: shift.cashPlaceId, shiftId: shift.id, currency: input.currency, amount: input.amount, kind: "OTHER_INCOME", rateUsed: rate, note: input.note, refType: "income", refId: income.id }]);
      await this.audit.record(tx, { action: "cash.other_income", entity: "shift", entityId: shift.id, summary: `${input.amount} ${input.currency}: ${input.note}` });
    });
  }

  // ───────────── money in / money out ─────────────

  /**
   * Everything that came in and went out over a period. Each currency stays separate; the base
   * figure converts every record at the rate frozen on it (never today's rate), so a past month
   * never changes when the rate moves. This is cash flow, never "profit".
   */
  async report(period: ReportPeriod): Promise<MoneyReportDto> {
    const { branchId } = this.ctx();
    const base = await this.db.currency.findFirstOrThrow({ where: { isBase: true } });
    const from = dayStart(period.from);
    const to = dayAfter(period.to);
    if (to.getTime() <= from.getTime()) throw new AppError("validation_failed", { to: ["period_reversed"] });

    const toBaseExact = (amount: number, rate: number) => Fraction.of(amount).mul(Fraction.of(10 ** base.minorUnits, rate));

    const sales = new Tally();
    const otherIncome = new Tally();
    const moves = await this.db.cashMove.findMany({
      where: { branchId, at: { gte: from, lt: to }, kind: { in: ["SALE", "CHANGE", "REFUND", "OTHER_INCOME"] } },
      select: { kind: true, currency: true, amount: true, rateUsed: true },
    });
    for (const m of moves) (m.kind === "OTHER_INCOME" ? otherIncome : sales).add(m.currency, Number(m.amount), toBaseExact(Number(m.amount), m.rateUsed));

    const expenses = new Tally();
    const goods = new Tally();
    const byCategory = new Map<string, { kind: "EXPENSE" | "GOODS"; t: Tally }>();
    const bySource = new Map<string, Tally>();
    const rows = await this.db.expense.findMany({
      where: { branchId, paidAt: { gte: from, lt: to } },
      select: { categoryId: true, kind: true, cashPlaceId: true, currency: true, amount: true, rateUsed: true },
    });
    for (const e of rows) {
      const n = Number(e.amount);
      const exact = toBaseExact(n, e.rateUsed);
      (e.kind === "GOODS" ? goods : expenses).add(e.currency, n, exact);
      const c = byCategory.get(e.categoryId) ?? { kind: e.kind, t: new Tally() };
      c.t.add(e.currency, n, exact);
      byCategory.set(e.categoryId, c);
      const p = bySource.get(e.cashPlaceId) ?? new Tally();
      p.add(e.currency, n, exact);
      bySource.set(e.cashPlaceId, p);
    }

    const moneyIn = Tally.sum(sales, otherIncome);
    const moneyOut = Tally.sum(expenses, goods);
    return {
      from: period.from,
      to: period.to,
      moneyIn: { sales: sales.done(), otherIncome: otherIncome.done(), total: moneyIn.done() },
      moneyOut: { expenses: expenses.done(), goods: goods.done(), total: moneyOut.done() },
      net: Tally.diff(moneyIn, moneyOut).done(),
      byCategory: [...byCategory]
        .map(([categoryId, c]) => ({ categoryId, kind: c.kind, count: c.t.count, totals: c.t.done() }))
        .sort((a, b) => b.totals.base - a.totals.base),
      bySource: [...bySource].map(([cashPlaceId, t]) => ({ cashPlaceId, count: t.count, totals: t.done() })).sort((a, b) => b.totals.base - a.totals.base),
    };
  }
}

/** Running per-currency totals with an exact base-currency value; rounded once, in done(). */
class Tally {
  byCurrency: Record<string, number> = {};
  exact: Fraction = Fraction.ZERO;
  count = 0;

  add(currency: string, amount: number, baseExact: Fraction): void {
    this.byCurrency[currency] = (this.byCurrency[currency] ?? 0) + amount;
    this.exact = this.exact.add(baseExact);
    this.count++;
  }

  done(): MoneyTotals {
    return { byCurrency: this.byCurrency, base: Number(this.exact.round()) };
  }

  static sum(...ts: Tally[]): Tally {
    const out = new Tally();
    for (const t of ts) {
      for (const [c, n] of Object.entries(t.byCurrency)) out.byCurrency[c] = (out.byCurrency[c] ?? 0) + n;
      out.exact = out.exact.add(t.exact);
      out.count += t.count;
    }
    return out;
  }

  static diff(a: Tally, b: Tally): Tally {
    const out = Tally.sum(a);
    for (const [c, n] of Object.entries(b.byCurrency)) out.byCurrency[c] = (out.byCurrency[c] ?? 0) - n;
    out.exact = out.exact.sub(b.exact);
    return out;
  }
}

/** Start of a calendar day in the store's time zone (Beirut by default), as a UTC instant. */
export function dayStart(day: string, timeZone = process.env.TZ || "Asia/Beirut"): Date {
  const utcMidnight = new Date(`${day}T00:00:00Z`);
  // the zone's offset that day, e.g. GMT+02:00 (winter) or GMT+03:00 (summer)
  const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(utcMidnight).find((p) => p.type === "timeZoneName")?.value ?? "";
  const m = name.match(/GMT([+-])(\d{2}):(\d{2})/);
  const minutes = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  return new Date(utcMidnight.getTime() - minutes * 60_000);
}

export const dayAfter = (day: string): Date => new Date(dayStart(day).getTime() + 86_400_000);
