-- CreateEnum
CREATE TYPE "ExpenseKind" AS ENUM ('EXPENSE', 'GOODS');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CashPlaceKind" ADD VALUE 'BANK';
ALTER TYPE "CashPlaceKind" ADD VALUE 'WALLET';
ALTER TYPE "CashPlaceKind" ADD VALUE 'OWNER';

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "kind" "ExpenseKind" NOT NULL DEFAULT 'EXPENSE',
ADD COLUMN     "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "payee" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "ExpenseCategory" ADD COLUMN     "kind" "ExpenseKind" NOT NULL DEFAULT 'EXPENSE';

-- CreateIndex
CREATE INDEX "Expense_branchId_paidAt_idx" ON "Expense"("branchId", "paidAt");
