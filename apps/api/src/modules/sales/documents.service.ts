import { Injectable } from "@nestjs/common";
import type { Invoice, Prisma, Quote, QuoteLine } from "@prisma/client";
import {
  manualDiscountBp,
  priceCart,
  withinLimit,
  type InvoiceDetailDto,
  type InvoiceDto,
  type InvoiceInput,
  type InvoicesQuery,
  type Page,
  type QuoteDto,
  type QuoteInput,
  type QuotesQuery,
} from "@pos/shared";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { nextNumber } from "../../core/numbering";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AccessService } from "../access/access.service";
import { AuditService } from "../audit/audit.service";
import { CatalogueRepo, RETAIL_LIST } from "../catalogue/catalogue.repo";
import { DiscountsService } from "../catalogue/discounts.service";
import { dayAfter, dayStart } from "../cash/cash.service";
import { DebtLedger } from "../customers/debt.ledger";
import { currentTaxBp } from "../settings/settings.service";
import { SalesService } from "./sales.service";

const DAY = 86_400_000;

/** Quotations (a priced offer, nothing moves) and invoices (the formal document for a sale). */
@Injectable()
export class DocumentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly catalogue: CatalogueRepo,
    private readonly discounts: DiscountsService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly debts: DebtLedger,
    private readonly sales: SalesService,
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

  // ───────────── quotations ─────────────

  private quoteDto(q: Quote & { lines: QuoteLine[] }, saleNumber: number | null): QuoteDto {
    const expired = q.status === "OPEN" && q.validUntil.getTime() < Date.now();
    return {
      id: q.id,
      number: q.number,
      at: q.at.toISOString(),
      customerId: q.customerId,
      customerName: q.customerName,
      priceList: q.priceListId,
      taxBp: q.taxBp,
      subtotal: q.subtotal,
      discount: q.discount,
      total: q.total,
      discountBp: q.discountBp,
      validUntil: q.validUntil.toISOString(),
      note: q.note,
      status: expired ? "EXPIRED" : q.status,
      saleId: q.saleId,
      saleNumber,
      closedByName: q.closedByName,
      closedAt: q.closedAt?.toISOString() ?? null,
      actorName: q.actorName,
      lines: q.lines.map((l) => ({ packId: l.packId, nameAr: l.nameAr, nameEn: l.nameEn, qty: l.qty, unitPrice: l.unitPrice, discountBp: l.discountBp, lineTotal: l.lineTotal })),
    };
  }

  private async quoteDtos(rows: (Quote & { lines: QuoteLine[] })[]): Promise<QuoteDto[]> {
    const saleIds = rows.flatMap((q) => (q.saleId ? [q.saleId] : []));
    const sales = saleIds.length ? await this.db.sale.findMany({ where: { id: { in: saleIds } }, select: { id: true, number: true } }) : [];
    const numbers = new Map(sales.map((s) => [s.id, s.number]));
    return rows.map((q) => this.quoteDto(q, q.saleId ? (numbers.get(q.saleId) ?? null) : null));
  }

  async quotes(q: QuotesQuery): Promise<Page<QuoteDto>> {
    const { branchId } = this.ctx();
    const now = new Date();
    const status: Prisma.QuoteWhereInput =
      q.status === "open" ? { status: "OPEN", validUntil: { gte: now } }
      : q.status === "expired" ? { status: "OPEN", validUntil: { lt: now } }
      : q.status === "accepted" ? { status: "ACCEPTED" }
      : q.status === "cancelled" ? { status: "CANCELLED" }
      : {};
    const where: Prisma.QuoteWhereInput = {
      branchId,
      ...status,
      ...(q.number ? { number: q.number } : {}),
      ...(q.from || q.to ? { at: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } } : {}),
      ...(q.customer ? { customerName: { contains: q.customer, mode: "insensitive" } } : {}),
      ...(q.actor ? { actorName: { contains: q.actor, mode: "insensitive" } } : {}),
      ...(q.totalMin !== undefined || q.totalMax !== undefined ? { total: { gte: q.totalMin, lte: q.totalMax } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.quote.findMany({ where, include: { lines: true }, orderBy: { number: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.db.quote.count({ where }),
    ]);
    return { items: await this.quoteDtos(rows), nextCursor: null, total };
  }

  async quote(id: string): Promise<QuoteDto> {
    const { branchId } = this.ctx();
    const q = await this.db.quote.findUnique({ where: { id }, include: { lines: true } });
    if (!q || q.branchId !== branchId) throw new AppError("not_found");
    return (await this.quoteDtos([q]))[0]!;
  }

  /** Prices come from the database, like a sale; the discount limit and wholesale right apply the same way. */
  async createQuote(input: QuoteInput): Promise<QuoteDto> {
    const { branchId, actor } = this.ctx();
    const g = await this.grants();
    const listId = input.priceList;
    if (listId !== RETAIL_LIST && g["sell.wholesale_price"] === undefined) throw new AppError("forbidden", { priceList: ["no_wholesale_permission"] });
    const id = await this.db.write(async (tx) => {
      const packs = await tx.pack.findMany({ where: { id: { in: input.lines.map((l) => l.packId) } }, include: { item: true } });
      const packById = new Map(packs.map((p) => [p.id, p]));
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
      const cart = priceCart(lines, input.discountBp);
      // the cashier's limit covers only what they added on top of the automatic discounts
      const autoCart = priceCart(lines.map((l, i) => ({ ...l, discountBp: auto[i]?.discountBp ?? 0 })), 0);
      const manualBp = manualDiscountBp(cart, autoCart);
      if (manualBp > 0 && !withinLimit(g["sell.discount"], manualBp)) throw new AppError("limit_exceeded", { discountBp: ["discount_over_limit"] });

      const customer = input.customerId ? await this.debts.customer(tx, input.customerId, branchId) : null;
      const number = await nextNumber(tx, "quote", branchId);
      const q = await tx.quote.create({
        data: {
          branchId,
          number,
          customerId: customer?.id ?? null,
          customerName: customer?.name ?? input.customerName,
          priceListId: listId,
          taxBp: await currentTaxBp(tx),
          subtotal: cart.subtotal,
          discount: cart.discount,
          total: cart.total,
          discountBp: input.discountBp,
          // the end of the last valid day
          validUntil: new Date(dayStart(new Date(Date.now() + input.validDays * DAY).toISOString().slice(0, 10)).getTime() + DAY - 1),
          note: input.note,
          actorId: actor.employeeId,
          actorName: actor.displayName,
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
              lineTotal: cart.lines[i]!.lineTotal,
            })),
          },
        },
      });
      await this.audit.record(tx, { action: "quote.create", entity: "quote", entityId: q.id, summary: `Quote #${number}: ${cart.total} (${lines.length} line(s))` });
      return q.id;
    });
    return this.quote(id);
  }

  async cancelQuote(id: string): Promise<QuoteDto> {
    const { branchId, actor } = this.ctx();
    await this.db.write(async (tx) => {
      const q = await tx.quote.findUnique({ where: { id } });
      if (!q || q.branchId !== branchId) throw new AppError("not_found");
      if (q.status !== "OPEN") throw new AppError("conflict", { _: ["quote_not_open"] });
      await tx.quote.update({ where: { id }, data: { status: "CANCELLED", closedById: actor.employeeId, closedByName: actor.displayName, closedAt: new Date() } });
      await this.audit.record(tx, { action: "quote.cancel", entity: "quote", entityId: id, summary: `Quote #${q.number} cancelled` });
    });
    return this.quote(id);
  }

  // ───────────── invoices ─────────────

  private async invoiceDtos(rows: Invoice[]): Promise<InvoiceDto[]> {
    const sales = rows.length
      ? await this.db.sale.findMany({ where: { id: { in: rows.map((r) => r.saleId) } }, select: { id: true, number: true, total: true, voids: { select: { id: true } } } })
      : [];
    const byId = new Map(sales.map((s) => [s.id, s]));
    return rows.map((r) => {
      const s = byId.get(r.saleId);
      return {
        id: r.id,
        number: r.number,
        at: r.at.toISOString(),
        saleId: r.saleId,
        saleNumber: s?.number ?? 0,
        customerId: r.customerId,
        customerName: r.customerName,
        customerAddress: r.customerAddress,
        customerPhone: r.customerPhone,
        customerTaxNumber: r.customerTaxNumber,
        note: r.note,
        actorName: r.actorName,
        total: s?.total ?? 0,
        voided: !!s?.voids.length,
      };
    });
  }

  async invoices(q: InvoicesQuery): Promise<Page<InvoiceDto>> {
    const { branchId } = this.ctx();
    const sales: Prisma.SaleWhereInput = {
      ...(q.saleNumber ? { number: q.saleNumber } : {}),
      ...(q.totalMin !== undefined || q.totalMax !== undefined ? { total: { gte: q.totalMin, lte: q.totalMax } } : {}),
    };
    const saleIds = Object.keys(sales).length ? (await this.db.sale.findMany({ where: { branchId, ...sales }, select: { id: true } })).map((s) => s.id) : null;
    const where: Prisma.InvoiceWhereInput = {
      branchId,
      ...(saleIds ? { saleId: { in: saleIds } } : {}),
      ...(q.number ? { number: q.number } : {}),
      ...(q.from || q.to ? { at: { ...(q.from ? { gte: dayStart(q.from) } : {}), ...(q.to ? { lt: dayAfter(q.to) } : {}) } } : {}),
      ...(q.customer ? { customerName: { contains: q.customer, mode: "insensitive" } } : {}),
      ...(q.actor ? { actorName: { contains: q.actor, mode: "insensitive" } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.invoice.findMany({ where, orderBy: { number: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.db.invoice.count({ where }),
    ]);
    return { items: await this.invoiceDtos(rows), nextCursor: null, total };
  }

  async invoice(id: string): Promise<InvoiceDetailDto> {
    const { branchId } = this.ctx();
    const r = await this.db.invoice.findUnique({ where: { id } });
    if (!r || r.branchId !== branchId) throw new AppError("not_found");
    return { ...(await this.invoiceDtos([r]))[0]!, sale: await this.sales.forDocument(r.saleId, branchId) };
  }

  /** The invoice for a sale. Once per sale: asking again returns the one already issued. */
  async issueInvoice(input: InvoiceInput): Promise<InvoiceDetailDto> {
    const { branchId, actor } = this.ctx();
    const existing = await this.db.invoice.findUnique({ where: { saleId: input.saleId } });
    if (existing && existing.branchId === branchId) return this.invoice(existing.id);
    const id = await this.db.write(async (tx) => {
      const sale = await tx.sale.findUnique({ where: { id: input.saleId }, include: { voids: true } });
      if (!sale || sale.branchId !== branchId) throw new AppError("not_found");
      if (sale.voids.length) throw new AppError("conflict", { _: ["sale_voided"] });
      const customer = sale.customerId ? await tx.customer.findUnique({ where: { id: sale.customerId } }) : null;
      const name = input.customerName || customer?.name || sale.customerName;
      if (!name) throw new AppError("validation_failed", { customerName: ["required"] });
      const number = await nextNumber(tx, "invoice", branchId);
      const inv = await tx.invoice.create({
        data: {
          branchId,
          number,
          saleId: sale.id,
          customerId: customer?.id ?? null,
          customerName: name,
          customerAddress: input.customerAddress || customer?.address || "",
          customerPhone: input.customerPhone || customer?.phone || "",
          customerTaxNumber: input.customerTaxNumber || customer?.taxNumber || "",
          note: input.note,
          actorId: actor.employeeId,
          actorName: actor.displayName,
        },
      });
      await this.audit.record(tx, { action: "invoice.issue", entity: "invoice", entityId: inv.id, summary: `Invoice #${number} for sale #${sale.number} (${name})` });
      return inv.id;
    });
    return this.invoice(id);
  }

  /** The invoice already issued for a sale, if any (the sale sheet shows it). */
  async invoiceForSale(saleId: string): Promise<{ id: string; number: number } | null> {
    const { branchId } = this.ctx();
    const r = await this.db.invoice.findUnique({ where: { saleId } });
    return r && r.branchId === branchId ? { id: r.id, number: r.number } : null;
  }
}
