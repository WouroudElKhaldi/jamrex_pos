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
  async supplier(tx: Tx, id: string, branchId: string, field = "supplierId"): Promise<Supplier> {
    const s = await tx.supplier.findUnique({ where: { id } });
    if (!s || s.branchId !== branchId) throw new AppError(field === "id" ? "not_found" : "validation_failed", field === "id" ? undefined : { [field]: ["unknown_supplier"] });
    return s;
  }
}
