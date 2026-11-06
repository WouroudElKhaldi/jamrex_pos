import { Injectable } from "@nestjs/common";
import type { Supplier, SupplierMoveKind } from "@prisma/client";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import type { Tx } from "../../core/prisma/prisma.service";

export interface SupplierMoveSpec {
  branchId: string;
  supplierId: string;
  /** + we owe more, − we owe less, base minor units */
  amount: number;
  kind: SupplierMoveKind;
  refType?: string;
  refId?: string;
  note?: string;
}

/** The only code that writes what we owe suppliers. Every change is a new SupplierMove row; the balance is their sum. */
@Injectable()
export class SupplierLedger {
  async balance(tx: Tx, supplierId: string): Promise<number> {
    const r = await tx.supplierMove.aggregate({ _sum: { amount: true }, where: { supplierId } });
    return r._sum.amount ?? 0;
  }

  async post(tx: Tx, moves: SupplierMoveSpec[]): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    await tx.supplierMove.createMany({
      data: moves.map((m) => ({
        branchId: m.branchId,
        supplierId: m.supplierId,
        amount: m.amount,
        kind: m.kind,
        refType: m.refType ?? null,
        refId: m.refId ?? null,
        note: m.note ?? "",
        actorId: actor.employeeId,
        actorName: actor.displayName,
      })),
    });
  }

  /** A supplier of this branch, or a refusal. */
  /**
   * What is still open of each thing we owe (opening balance, purchases, upward corrections):
   * every payment, return or downward correction settles the oldest first. Credit left over
   * settles the next ones as they come.
   */
  async open(tx: Tx, supplierId: string): Promise<{ refType: string | null; refId: string | null; at: Date; amount: number; left: number }[]> {
    const moves = await tx.supplierMove.findMany({ where: { supplierId }, orderBy: { id: "asc" }, select: { amount: true, refType: true, refId: true, at: true } });
    const debts: { refType: string | null; refId: string | null; at: Date; amount: number; left: number }[] = [];
    let credit = 0;
    let head = 0;
    const settle = () => {
      while (credit > 0 && head < debts.length) {
        const d = debts[head]!;
        const take = Math.min(credit, d.left);
        d.left -= take;
        credit -= take;
        if (d.left === 0) head++;
      }
    };
    for (const m of moves) {
      if (m.amount > 0) debts.push({ refType: m.refType, refId: m.refId, at: m.at, amount: m.amount, left: m.amount });
      else credit += -m.amount;
      settle();
    }
    return debts;
  }

  async supplier(tx: Tx, id: string, branchId: string, field = "supplierId"): Promise<Supplier> {
    const s = await tx.supplier.findUnique({ where: { id } });
    if (!s || s.branchId !== branchId) throw new AppError(field === "id" ? "not_found" : "validation_failed", field === "id" ? undefined : { [field]: ["unknown_supplier"] });
    return s;
  }
}
