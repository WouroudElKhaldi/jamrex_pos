import { Injectable } from "@nestjs/common";
import type { Prisma, Supplier } from "@prisma/client";
import {
  normalizeSearch,
  type Page,
  type PayableRowDto,
  type SupplierAdjustInput,
  type SupplierDto,
  type SupplierInput,
  type SupplierOpeningInput,
  type SuppliersQuery,
  type SupplierStatementLineDto,
} from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { SupplierLedger } from "./supplier.ledger";

const STATEMENT_ROWS = 2000;

/** Suppliers and what we owe them. Paying them goes through cash (a goods payment with the supplier set). */
@Injectable()
export class SuppliersService {
  constructor(
    private readonly db: PrismaService,
    private readonly ledger: SupplierLedger,
    private readonly audit: AuditService,
  ) {}

  private ctx() {
    const ctx = RequestContextStore.get();
    if (!ctx.branchId) throw new AppError("forbidden", { _: ["no_branch"] });
    return { branchId: ctx.branchId, actor: ctx.actor! };
  }

  private toDto(s: Supplier, balance: number): SupplierDto {
    return { id: s.id, name: s.name, contact: s.contact, phone: s.phone, address: s.address, taxNumber: s.taxNumber, notes: s.notes, email: s.email, paymentTermsDays: s.paymentTermsDays, active: s.active, balance };
  }

  private async balances(ids: string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows = await this.db.supplierMove.groupBy({ by: ["supplierId"], where: { supplierId: { in: ids } }, _sum: { amount: true } });
    return new Map(rows.map((r) => [r.supplierId, r._sum.amount ?? 0]));
  }

  async list(q: SuppliersQuery): Promise<Page<SupplierDto>> {
    const { branchId } = this.ctx();
    const tokens = q.q ? normalizeSearch(q.q).split(" ").filter(Boolean).slice(0, 6) : [];
    const and: Prisma.SupplierWhereInput[] = tokens.map((t) => ({ searchName: { contains: t } }));
    if (q.owing || q.balanceMin !== undefined || q.balanceMax !== undefined) {
      const min = q.owing ? Math.max(1, q.balanceMin ?? 1) : (q.balanceMin ?? -Infinity);
      const max = q.balanceMax ?? Infinity;
      const sums = await this.db.supplierMove.groupBy({ by: ["supplierId"], where: { branchId }, _sum: { amount: true } });
      const inside = (n: number) => n >= min && n <= max;
      const pick = (keep: boolean) => sums.filter((s) => inside(s._sum.amount ?? 0) === keep).map((s) => s.supplierId);
      // suppliers with no moves are at 0
      and.push(inside(0) ? { id: { notIn: pick(false) } } : { id: { in: pick(true) } });
    }
    const where: Prisma.SupplierWhereInput = {
      branchId,
      AND: and,
      ...(q.address ? { address: { contains: q.address, mode: "insensitive" } } : {}),
      ...(q.active ? { active: q.active === "yes" } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.supplier.findMany({ where, orderBy: [{ searchName: "asc" }, { id: "asc" }], skip: (q.page - 1) * q.limit, take: q.limit }),
      this.db.supplier.count({ where }),
    ]);
    const balances = await this.balances(rows.map((s) => s.id));
    return { items: rows.map((s) => this.toDto(s, balances.get(s.id) ?? 0)), nextCursor: null, total };
  }

  /** Name, contact and phone all feed the search. */
  private searchName(input: SupplierInput): string {
    return normalizeSearch(`${input.name} ${input.contact} ${input.phone}`);
  }

  async create(input: SupplierInput): Promise<SupplierDto> {
    const { branchId } = this.ctx();
    return this.db.write(async (tx) => {
      const s = await tx.supplier.create({ data: { ...input, branchId, searchName: this.searchName(input) } });
      await this.audit.record(tx, { action: "supplier.create", entity: "supplier", entityId: s.id, summary: s.name, after: input });
      return this.toDto(s, 0);
    });
  }

  async update(id: string, input: SupplierInput): Promise<SupplierDto> {
    const { branchId } = this.ctx();
    return this.db.write(async (tx) => {
      const before = await this.ledger.supplier(tx, id, branchId, "id");
      const s = await tx.supplier.update({ where: { id }, data: { ...input, searchName: this.searchName(input) } });
      await this.audit.record(tx, { action: "supplier.update", entity: "supplier", entityId: s.id, summary: s.name, before, after: input });
      return this.toDto(s, await this.ledger.balance(tx, id));
    });
  }

  async detail(id: string): Promise<SupplierDto> {
    const { branchId } = this.ctx();
    const s = await this.ledger.supplier(this.db, id, branchId, "id");
    return this.toDto(s, await this.ledger.balance(this.db, id));
  }

  /** Every movement with the balance after it, newest first. */
  async statement(id: string): Promise<SupplierStatementLineDto[]> {
    const { branchId } = this.ctx();
    await this.ledger.supplier(this.db, id, branchId, "id");
    const moves = await this.db.supplierMove.findMany({ where: { supplierId: id }, orderBy: { id: "desc" }, take: STATEMENT_ROWS });
    const refs = (type: string) => moves.flatMap((m) => (m.refType === type && m.refId ? [m.refId] : []));
    const [receipts, payments, returns] = await Promise.all([
      this.db.goodsReceipt.findMany({ where: { id: { in: refs("receipt") } }, select: { id: true, number: true } }),
      this.db.expense.findMany({ where: { id: { in: refs("expense") } }, select: { id: true, number: true } }),
      this.db.purchaseReturn.findMany({ where: { id: { in: refs("purchaseReturn") } }, select: { id: true, number: true } }),
    ]);
    const numbers = new Map([...receipts, ...payments, ...returns].map((r) => [r.id, r.number]));
    let balance = await this.ledger.balance(this.db, id);
    return moves.map((m) => {
      const line: SupplierStatementLineDto = { id: m.id.toString(), at: m.at.toISOString(), kind: m.kind, amount: m.amount, balance, refId: m.refId, number: m.refId ? (numbers.get(m.refId) ?? null) : null, note: m.note, actorName: m.actorName };
      balance -= m.amount;
      return line;
    });
  }

  /** What we already owed before this system. Only while the account is empty, so it can't be entered twice. */
  async opening(id: string, input: SupplierOpeningInput): Promise<SupplierDto> {
    const { branchId } = this.ctx();
    await this.db.write(async (tx) => {
      const s = await this.ledger.supplier(tx, id, branchId, "id");
      if ((await tx.supplierMove.count({ where: { supplierId: id } })) > 0) throw new AppError("conflict", { _: ["account_not_empty"] });
      await this.ledger.post(tx, [{ branchId, supplierId: id, amount: input.amount, kind: "OPENING", note: input.note }]);
      await this.audit.record(tx, { action: "supplier.opening", entity: "supplier", entityId: id, summary: `${s.name}: opening balance ${input.amount}`, after: input });
    });
    return this.detail(id);
  }

  /** A correction or credit note. It stays on the statement, with who and why. */
  async adjust(id: string, input: SupplierAdjustInput): Promise<SupplierDto> {
    const { branchId } = this.ctx();
    await this.db.write(async (tx) => {
      const s = await this.ledger.supplier(tx, id, branchId, "id");
      await this.ledger.post(tx, [{ branchId, supplierId: id, amount: input.amount, kind: "ADJUST", note: input.reason }]);
      await this.audit.record(tx, { action: "supplier.adjust", entity: "supplier", entityId: id, summary: `${s.name}: ${input.amount > 0 ? "+" : ""}${input.amount} (${input.reason})`, after: input });
    });
    return this.detail(id);
  }

  /** Who we owe and how much, biggest first. */
  async payables(): Promise<PayableRowDto[]> {
    const { branchId } = this.ctx();
    const sums = await this.db.supplierMove.groupBy({ by: ["supplierId"], where: { branchId }, _sum: { amount: true }, having: { amount: { _sum: { gt: 0 } } } });
    if (!sums.length) return [];
    const ids = sums.map((s) => s.supplierId);
    const [suppliers, lastPaid] = await Promise.all([
      this.db.supplier.findMany({ where: { id: { in: ids } } }),
      this.db.supplierMove.groupBy({ by: ["supplierId"], where: { supplierId: { in: ids }, kind: "PAYMENT" }, _max: { at: true } }),
    ]);
    const balance = new Map(sums.map((s) => [s.supplierId, s._sum.amount ?? 0]));
    const paid = new Map(lastPaid.map((p) => [p.supplierId, p._max.at?.toISOString() ?? null]));
    const now = Date.now();
    const rows: PayableRowDto[] = [];
    for (const s of suppliers) {
      const open = (await this.ledger.open(this.db, s.id)).filter((d) => d.left > 0);
      const due = (d: { at: Date }) => d.at.getTime() + s.paymentTermsDays * 86_400_000;
      rows.push({
        supplierId: s.id,
        name: s.name,
        phone: s.phone,
        balance: balance.get(s.id) ?? 0,
        lastPaymentAt: paid.get(s.id) ?? null,
        paymentTermsDays: s.paymentTermsDays,
        overdue: open.filter((d) => due(d) < now).reduce((n, d) => n + d.left, 0),
        oldestUnpaidAt: open[0]?.at.toISOString() ?? null,
      });
    }
    return rows.sort((a, b) => b.overdue - a.overdue || b.balance - a.balance);
  }
}
