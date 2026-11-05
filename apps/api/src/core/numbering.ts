import type { Tx } from "./prisma/prisma.service";

/**
 * Next gap-free number for a document type in a branch (receipt 1, 2, 3…). Runs inside the
 * caller's transaction: if the document fails to save, the number is never used and never skipped.
 * The row lock taken by the upsert serialises concurrent callers.
 */
export async function nextNumber(tx: Tx, key: string, branchId: string): Promise<number> {
  const rows = await tx.$queryRaw<{ n: number }[]>`
    INSERT INTO "NumberSequence" ("key", "branchId", "next") VALUES (${key}, ${branchId}, 2)
    ON CONFLICT ("key", "branchId") DO UPDATE SET "next" = "NumberSequence"."next" + 1
    RETURNING "next" - 1 AS n`;
  return Number(rows[0]!.n);
}
