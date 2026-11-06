import { Injectable } from "@nestjs/common";
import { Prisma, type Location, type StockForm, type StockMoveKind } from "@prisma/client";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import type { Tx } from "../../core/prisma/prisma.service";

export interface MoveSpec {
  branchId: string;
  locationId: string;
  itemId: string;
  form: StockForm;
  qtyBase: number;
  kind: StockMoveKind;
  unitCostMilli?: number | null;
  reason?: string;
  note?: string;
  refType?: string;
  refId?: string;
  groupId?: string;
}

/**
 * The only code that writes stock. Every change is a new StockMove row; on-hand is their sum.
 * Movements that would take a location below zero are refused here, except sales (the till must
 * never be blocked by a wrong count; the negative shows up on the stock screen instead).
 */
@Injectable()
export class StockLedger {
  /**
   * Where this person's sales take stock from, and where their returns go back to: their van if
   * they have one in this branch, otherwise the shop floor.
   */
  async salesLocation(tx: Tx, branchId: string, employeeId: string): Promise<Location> {
    const van = await tx.location.findFirst({ where: { branchId, kind: "VAN", employeeId, active: true } });
    if (van) return van;
    const floor = await tx.location.findFirst({ where: { branchId, isSalesDefault: true, active: true } });
    if (!floor) throw new AppError("conflict", { _: ["no_sales_location"] });
    return floor;
  }

  async onHand(tx: Tx, where: { itemId: string; locationId?: string; form?: StockForm; locationIds?: string[] }): Promise<number> {
    const r = await tx.stockMove.aggregate({
      _sum: { qtyBase: true },
      where: {
        itemId: where.itemId,
        ...(where.locationId ? { locationId: where.locationId } : {}),
        ...(where.locationIds ? { locationId: { in: where.locationIds } } : {}),
        ...(where.form ? { form: where.form } : {}),
      },
    });
    return r._sum.qtyBase ?? 0;
  }

  /** Sums per (item, location, form) for many items at once. */
  async levels(tx: Tx, itemIds: string[], locationIds: string[]): Promise<{ itemId: string; locationId: string; form: StockForm; qty: number }[]> {
    if (itemIds.length === 0 || locationIds.length === 0) return [];
    const rows = await tx.$queryRaw<{ itemId: string; locationId: string; form: StockForm; qty: bigint }[]>`
      SELECT "itemId", "locationId", "form", SUM("qtyBase") AS qty
      FROM "StockMove"
      WHERE "itemId" IN (${Prisma.join(itemIds)}) AND "locationId" IN (${Prisma.join(locationIds)})
      GROUP BY "itemId", "locationId", "form"`;
    return rows.map((r) => ({ ...r, qty: Number(r.qty) }));
  }

  async post(tx: Tx, moves: MoveSpec[], opts: { allowNegative?: boolean } = {}): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    if (!opts.allowNegative) {
      // net effect per (item, location, form) of this batch must not take it below zero
      const net = new Map<string, MoveSpec & { delta: number }>();
      for (const m of moves) {
        const k = `${m.itemId}|${m.locationId}|${m.form}`;
        const cur = net.get(k);
        net.set(k, { ...m, delta: (cur?.delta ?? 0) + m.qtyBase });
      }
      for (const n of net.values()) {
        if (n.delta >= 0) continue;
        const have = await this.onHand(tx, { itemId: n.itemId, locationId: n.locationId, form: n.form });
        if (have + n.delta < 0) throw new AppError("conflict", { qtyBase: [`not_enough_stock:${have}`] });
      }
    }
    await tx.stockMove.createMany({
      data: moves.map((m) => ({
        branchId: m.branchId,
        locationId: m.locationId,
        itemId: m.itemId,
        form: m.form,
        qtyBase: m.qtyBase,
        kind: m.kind,
        unitCostMilli: m.unitCostMilli ?? null,
        reason: m.reason ?? "",
        note: m.note ?? "",
        refType: m.refType ?? null,
        refId: m.refId ?? null,
        groupId: m.groupId ?? null,
        actorId: actor.employeeId,
        actorName: actor.displayName,
      })),
    });
  }
}
