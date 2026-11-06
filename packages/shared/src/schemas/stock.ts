import { z } from "zod";
import { amountFilter, dayFilter, id, optionalText, pageNumber, pagedQuery, textFilter } from "./common.js";

export const stockForm = z.enum(["SEALED", "LOOSE"]);
export type StockForm = z.infer<typeof stockForm>;

const qty = z.number().int().min(1).max(10_000_000);

export const receiveLineInput = z.object({
  packId: id,
  qtyPacks: qty,
  /** cost of ONE PACK as paid (e.g. a carton), in milli-minor units; the server derives the unit cost */
  packCostMilli: z.number().int().min(0).max(1_000_000_000_000),
  /** the supplier's discount on this line, basis points (1000 = 10%) */
  discountBp: z.number().int().min(0).max(10_000).default(0),
  locationId: id,
  form: stockForm,
});

export const receiveInput = z.object({
  /** a supplier on file: the delivery's cost is added to what we owe them (a purchase) */
  supplierId: id.optional(),
  /** received against this approved purchase order (same supplier) */
  purchaseOrderId: id.optional(),
  source: optionalText(120),
  reference: optionalText(60),
  note: optionalText(500),
  lines: z.array(receiveLineInput).min(1).max(500),
});
export type ReceiveInput = z.infer<typeof receiveInput>;

export const ADJUST_REASONS = ["count", "damaged", "expired", "found", "other"] as const;
export const adjustInput = z.object({
  locationId: id,
  itemId: id,
  form: stockForm,
  /** + adds, − removes; base units */
  qtyBase: z.number().int().min(-10_000_000).max(10_000_000).refine((n) => n !== 0, "zero_quantity"),
  reason: z.enum(ADJUST_REASONS),
  note: optionalText(300),
});
export type AdjustInput = z.infer<typeof adjustInput>;

export const transferInput = z
  .object({ fromLocationId: id, toLocationId: id, itemId: id, form: stockForm, qtyBase: qty, note: optionalText(300) })
  .refine((v) => v.fromLocationId !== v.toLocationId, { message: "same_location", path: ["toLocationId"] });
export type TransferInput = z.infer<typeof transferInput>;

/** Breaking sealed cartons open: N cartons of `packId` become N × size loose units, same place. */
export const openCartonInput = z.object({ locationId: id, packId: id, cartons: qty });
export type OpenCartonInput = z.infer<typeof openCartonInput>;

export const countStartInput = z.object({ locationId: id, note: optionalText(300) });
export const countLineInput = z.object({ itemId: id, form: stockForm, counted: z.number().int().min(0).max(10_000_000) });
export type CountLineInput = z.infer<typeof countLineInput>;

export const stockQuery = z.object({
  q: z.string().trim().max(100).optional(),
  locationId: id.optional(),
  alert: z.enum(["LOW", "OUT", "RESTOCK"]).optional(),
  categoryId: id.optional(),
  brandId: id.optional(),
  qtyMin: amountFilter,
  qtyMax: amountFilter,
  page: pageNumber.optional(),
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type StockQuery = z.infer<typeof stockQuery>;

/** 47 units at 12 per carton → 3 cartons and 11 loose. Display only: storage is always base units. */
export function splitCartons(qtyBase: number, perCarton: number | null): { cartons: number; loose: number } {
  if (!perCarton || perCarton <= 1) return { cartons: 0, loose: qtyBase };
  const sign = qtyBase < 0 ? -1 : 1;
  const abs = Math.abs(qtyBase);
  return { cartons: sign * Math.floor(abs / perCarton), loose: sign * (abs % perCarton) };
}

/** Moving average cost after a receipt. On-hand ≤ 0 (or no old cost) → the new cost alone. */
export function movingAverageCost(onHand: number, oldCostMilli: number | null, received: number, receivedCostMilli: number): number {
  if (received <= 0) return oldCostMilli ?? receivedCostMilli;
  if (onHand <= 0 || oldCostMilli === null) return receivedCostMilli;
  const total = BigInt(onHand) * BigInt(oldCostMilli) + BigInt(received) * BigInt(receivedCostMilli);
  const units = BigInt(onHand + received);
  return Number((total * 2n + units) / (units * 2n)); // rounded half up, exact in BigInt
}

export const movementsQuery = z.object({
  kind: z.enum(["RECEIVE", "SALE", "RETURN", "VOID", "ADJUST", "TRANSFER", "REPACK", "OPENING", "DELIVERY", "SUPPLIER_RETURN"]).optional(),
  reason: z.string().max(30).optional(),
  itemId: id.optional(),
  item: textFilter,
  locationId: id.optional(),
  actor: textFilter,
  note: textFilter,
  qtyMin: amountFilter,
  qtyMax: amountFilter,
  from: dayFilter,
  to: dayFilter,
  page: pageNumber.default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(25),
});
export type MovementsQuery = z.infer<typeof movementsQuery>;

export const locationInput = z.object({
  kind: z.enum(["BACKROOM", "FLOOR", "VAN", "OTHER"]),
  nameAr: z.string().trim().min(1).max(60),
  nameEn: z.string().trim().min(1).max(60),
  isSalesDefault: z.boolean().default(false),
  /** VAN only: the rep who sells from it. Their sales take stock from here, not the shop floor. */
  employeeId: id.nullable().default(null),
  active: z.boolean().default(true),
});
export type LocationInput = z.infer<typeof locationInput>;

/** Goods received, a page at a time, newest first. */
export const receiptsQuery = z.object({
  ...pagedQuery,
  from: dayFilter,
  to: dayFilter,
  number: z.coerce.number().int().min(1).optional(),
  source: textFilter,
  reference: textFilter,
  actor: textFilter,
  /** an item's name, code or barcode text: receipts with a line of it */
  item: textFilter,
  locationId: id.optional(),
  supplierId: id.optional(),
  /** yes: purchases from a supplier on file · no: everything else (head office, transfers in…) */
  supplied: z.enum(["yes", "no"]).optional(),
});
export type ReceiptsQuery = z.infer<typeof receiptsQuery>;

/** Stocktakes, a page at a time, newest first. */
export const countsQuery = z.object({
  ...pagedQuery,
  from: dayFilter,
  to: dayFilter,
  status: z.enum(["OPEN", "APPROVED", "CANCELLED"]).optional(),
  locationId: id.optional(),
  actor: textFilter,
});
export type CountsQuery = z.infer<typeof countsQuery>;

export const PURCHASE_RETURN_REASONS = ["damaged", "expired", "wrong", "extra", "other"] as const;

/** Goods from a purchase going back to its supplier: whole packs, at most what is left of each line. */
export const purchaseReturnInput = z.object({
  receiptId: id,
  reason: z.enum(PURCHASE_RETURN_REASONS),
  /** the supplier's credit note number, if they gave one */
  reference: optionalText(60),
  note: optionalText(500),
  lines: z
    .array(z.object({ receiptLineId: id, qtyPacks: qty }))
    .min(1)
    .max(500)
    .refine((ls) => new Set(ls.map((l) => l.receiptLineId)).size === ls.length, "duplicate_line"),
});
export type PurchaseReturnInput = z.infer<typeof purchaseReturnInput>;

export const purchaseReturnsQuery = z.object({
  ...pagedQuery,
  from: dayFilter,
  to: dayFilter,
  number: z.coerce.number().int().min(1).optional(),
  supplierId: id.optional(),
  receiptId: id.optional(),
  reason: z.enum(PURCHASE_RETURN_REASONS).optional(),
  reference: textFilter,
  actor: textFilter,
});
export type PurchaseReturnsQuery = z.infer<typeof purchaseReturnsQuery>;

/** A purchase order: what we ask a supplier for. Costs are what we expect to pay. */
export const purchaseOrderInput = z.object({
  supplierId: id,
  expectedOn: dayFilter,
  note: optionalText(500),
  lines: z
    .array(z.object({ packId: id, qtyPacks: qty, packCostMilli: z.number().int().min(0).max(1_000_000_000_000), discountBp: z.number().int().min(0).max(10_000).default(0) }))
    .min(1)
    .max(500),
});
export type PurchaseOrderInput = z.infer<typeof purchaseOrderInput>;

export const PO_STATES = ["draft", "approved", "partial", "received", "closed", "cancelled"] as const;
export const purchaseOrdersQuery = z.object({
  ...pagedQuery,
  from: dayFilter,
  to: dayFilter,
  number: z.coerce.number().int().min(1).optional(),
  supplierId: id.optional(),
  state: z.enum(PO_STATES).optional(),
  actor: textFilter,
});
export type PurchaseOrdersQuery = z.infer<typeof purchaseOrdersQuery>;
