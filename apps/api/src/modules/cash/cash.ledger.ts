import { Injectable } from "@nestjs/common";
import type { CashMoveKind } from "@prisma/client";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import type { Tx } from "../../core/prisma/prisma.service";

export interface CashMoveSpec {
  branchId: string;
  cashPlaceId: string;
  shiftId?: string | null;
  currency: string;
  /** + into the place, − out of it, minor units of `currency` */
  amount: number;
  kind: CashMoveKind;
  rateUsed: number;
  refType?: string;
  refId?: string;
  groupId?: string;
  note?: string;
}

/**
 * The only code that writes cash. Each currency stays separate: nothing is converted to be
 * stored. Balances are sums. Taking out more than the books hold is refused unless the caller
 * says otherwise (an expense really happened even if the books are off; a transfer of money the
 * books say isn't there is a mistake).
 */
@Injectable()
export class CashLedger {
  async balances(tx: Tx, cashPlaceId: string): Promise<Record<string, number>> {
    const rows = await tx.cashMove.groupBy({ by: ["currency"], where: { cashPlaceId }, _sum: { amount: true } });
    return Object.fromEntries(rows.map((r) => [r.currency, Number(r._sum.amount ?? 0n)]));
  }

  async balance(tx: Tx, cashPlaceId: string, currency: string): Promise<number> {
    const r = await tx.cashMove.aggregate({ where: { cashPlaceId, currency }, _sum: { amount: true } });
    return Number(r._sum.amount ?? 0n);
  }

  async post(tx: Tx, moves: CashMoveSpec[], opts: { allowNegative?: boolean } = {}): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    if (!opts.allowNegative) {
      for (const m of moves) {
        if (m.amount >= 0) continue;
        const have = await this.balance(tx, m.cashPlaceId, m.currency);
        if (have + m.amount < 0) throw new AppError("conflict", { amount: [`not_enough_cash:${have}`] });
      }
    }
    await tx.cashMove.createMany({
      data: moves.map((m) => ({
        branchId: m.branchId,
        cashPlaceId: m.cashPlaceId,
        shiftId: m.shiftId ?? null,
        currency: m.currency,
        amount: BigInt(m.amount),
        kind: m.kind,
        rateUsed: m.rateUsed,
        refType: m.refType ?? null,
        refId: m.refId ?? null,
        groupId: m.groupId ?? null,
        note: m.note ?? "",
        actorId: actor.employeeId,
        actorName: actor.displayName,
      })),
    });
  }
}
