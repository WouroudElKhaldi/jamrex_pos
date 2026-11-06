-- ───────────── Returns to a supplier: goods from a purchase go back; what we owe them drops ─────────────
ALTER TYPE "StockMoveKind" ADD VALUE 'SUPPLIER_RETURN';

CREATE TABLE "PurchaseReturn" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "supplierId" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "reference" TEXT NOT NULL DEFAULT '',
    "reason" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "total" INTEGER NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseReturn_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PurchaseReturn_branchId_number_key" ON "PurchaseReturn"("branchId", "number");
CREATE INDEX "PurchaseReturn_branchId_at_idx" ON "PurchaseReturn"("branchId", "at");
CREATE INDEX "PurchaseReturn_supplierId_idx" ON "PurchaseReturn"("supplierId");
CREATE INDEX "PurchaseReturn_receiptId_idx" ON "PurchaseReturn"("receiptId");

CREATE TABLE "PurchaseReturnLine" (
    "id" TEXT NOT NULL,
    "returnId" TEXT NOT NULL,
    "receiptLineId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "qtyPacks" INTEGER NOT NULL,
    "qtyBase" INTEGER NOT NULL,
    "locationId" TEXT NOT NULL,
    "form" "StockForm" NOT NULL,
    "unitCostMilli" INTEGER NOT NULL,

    CONSTRAINT "PurchaseReturnLine_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PurchaseReturnLine_returnId_idx" ON "PurchaseReturnLine"("returnId");
CREATE INDEX "PurchaseReturnLine_receiptLineId_idx" ON "PurchaseReturnLine"("receiptLineId");
ALTER TABLE "PurchaseReturnLine" ADD CONSTRAINT "PurchaseReturnLine_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "PurchaseReturn"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- a return is a record of what happened: never edited or removed
CREATE TRIGGER "PurchaseReturn_append_only" BEFORE UPDATE OR DELETE ON "PurchaseReturn" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "PurchaseReturn_no_truncate" BEFORE TRUNCATE ON "PurchaseReturn" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "PurchaseReturnLine_append_only" BEFORE UPDATE OR DELETE ON "PurchaseReturnLine" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "PurchaseReturnLine_no_truncate" BEFORE TRUNCATE ON "PurchaseReturnLine" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "PurchaseReturn" FROM pos_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON "PurchaseReturnLine" FROM pos_app;
  END IF;
END
$$;
