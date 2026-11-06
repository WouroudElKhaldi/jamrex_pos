-- ───────────── Suppliers ─────────────
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "searchName" TEXT NOT NULL DEFAULT '',
    "contact" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "taxNumber" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Supplier_branchId_searchName_idx" ON "Supplier"("branchId", "searchName");

-- ───────────── What we owe them ─────────────
CREATE TYPE "SupplierMoveKind" AS ENUM ('OPENING', 'PURCHASE', 'PAYMENT', 'RETURN', 'ADJUST');

CREATE TABLE "SupplierMove" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branchId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "kind" "SupplierMoveKind" NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,

    CONSTRAINT "SupplierMove_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SupplierMove_supplierId_id_idx" ON "SupplierMove"("supplierId", "id");
CREATE INDEX "SupplierMove_refType_refId_idx" ON "SupplierMove"("refType", "refId");

-- a goods payment may be for a supplier; a delivery may come from one
ALTER TABLE "Expense" ADD COLUMN "supplierId" TEXT;
CREATE INDEX "Expense_supplierId_idx" ON "Expense"("supplierId");
ALTER TABLE "GoodsReceipt" ADD COLUMN "supplierId" TEXT;
CREATE INDEX "GoodsReceipt_supplierId_idx" ON "GoodsReceipt"("supplierId");

-- ───────────── Append-only ─────────────
CREATE TRIGGER "SupplierMove_append_only" BEFORE UPDATE OR DELETE ON "SupplierMove" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "SupplierMove_no_truncate" BEFORE TRUNCATE ON "SupplierMove" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "SupplierMove" FROM pos_app;
  END IF;
END
$$;
