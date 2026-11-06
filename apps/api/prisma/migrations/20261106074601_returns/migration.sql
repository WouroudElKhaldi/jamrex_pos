-- CreateEnum
CREATE TYPE "ReturnCondition" AS ENUM ('SELLABLE', 'DAMAGED');

-- CreateTable
CREATE TABLE "SaleReturn" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "saleId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "cashPlaceId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "total" INTEGER NOT NULL,
    "refund" JSONB NOT NULL,
    "rates" JSONB NOT NULL,
    "roundingMilli" INTEGER NOT NULL,
    "clientRef" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleReturnLine" (
    "id" TEXT NOT NULL,
    "returnId" TEXT NOT NULL,
    "saleLineId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "qtyBase" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "condition" "ReturnCondition" NOT NULL,

    CONSTRAINT "SaleReturnLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SaleReturn_clientRef_key" ON "SaleReturn"("clientRef");

-- CreateIndex
CREATE INDEX "SaleReturn_saleId_idx" ON "SaleReturn"("saleId");

-- CreateIndex
CREATE INDEX "SaleReturn_shiftId_idx" ON "SaleReturn"("shiftId");

-- CreateIndex
CREATE UNIQUE INDEX "SaleReturn_branchId_number_key" ON "SaleReturn"("branchId", "number");

-- CreateIndex
CREATE INDEX "SaleReturnLine_saleLineId_idx" ON "SaleReturnLine"("saleLineId");

-- AddForeignKey
ALTER TABLE "SaleReturnLine" ADD CONSTRAINT "SaleReturnLine_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "SaleReturn"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────────── Integrity ─────────────
ALTER TABLE "SaleReturn" ADD CONSTRAINT "SaleReturn_total_nonneg" CHECK ("total" >= 0);
ALTER TABLE "SaleReturnLine" ADD CONSTRAINT "SaleReturnLine_qty_positive" CHECK ("qty" > 0 AND "qtyBase" > 0 AND "amount" >= 0);

-- ───────────── Append-only ─────────────
CREATE TRIGGER "SaleReturn_append_only" BEFORE UPDATE OR DELETE ON "SaleReturn" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "SaleReturn_no_truncate" BEFORE TRUNCATE ON "SaleReturn" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "SaleReturnLine_append_only" BEFORE UPDATE OR DELETE ON "SaleReturnLine" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "SaleReturnLine_no_truncate" BEFORE TRUNCATE ON "SaleReturnLine" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "SaleReturn", "SaleReturnLine" FROM pos_app;
  END IF;
END
$$;
