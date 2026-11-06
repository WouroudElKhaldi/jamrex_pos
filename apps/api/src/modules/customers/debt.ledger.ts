import { Injectable } from "@nestjs/common";
import type { Customer, DebtMoveKind } from "@prisma/client";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import type { Tx } from "../../core/prisma/prisma.service";

export interface DebtSpec {
  branchId: string;
  customerId: string;
  /** + owes more, − owes less, base minor units */
  amount: number;
  kind: DebtMoveKind;
  refType?: string;
  refId?: string;
  note?: string;
}

/** The only code that writes customer debts. Every change is a new DebtMove row; the balance is their sum. */
@Injectable()
export class DebtLedger {
  async balance(tx: Tx, customerId: string): Promise<number> {
    const r = await tx.debtMove.aggregate({ _sum: { amount: true }, where: { customerId } });
    return r._sum.amount ?? 0;
  }

  async post(tx: Tx, moves: DebtSpec[]): Promise<void> {
    const actor = RequestContextStore.get().actor!;
    await tx.debtMove.createMany({
      data: moves.map((m) => ({
        branchId: m.branchId,
        customerId: m.customerId,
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

  /** A customer of this branch, or a refusal. */
  async customer(tx: Tx, id: string, branchId: string): Promise<Customer> {
    const c = await tx.customer.findUnique({ where: { id } });
    if (!c || c.branchId !== branchId) throw new AppError("not_found");
    return c;
  }
}
