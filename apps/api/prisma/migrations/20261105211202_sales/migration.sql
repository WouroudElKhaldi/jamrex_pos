-- CreateTable
CREATE TABLE "Sale" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "shiftId" TEXT NOT NULL,
    "cashPlaceId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "priceListId" TEXT NOT NULL,
    "subtotal" INTEGER NOT NULL,
    "discount" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "discountBp" INTEGER NOT NULL DEFAULT 0,
    "taxBp" INTEGER NOT NULL DEFAULT 0,
    "rates" JSONB NOT NULL,
    "tendered" JSONB NOT NULL,
    "change" JSONB NOT NULL,
    "roundingMilli" INTEGER NOT NULL,
    "approvedById" TEXT,
    "approvedBy" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleLine" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "qtyBase" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "discountBp" INTEGER NOT NULL DEFAULT 0,
    "lineTotal" INTEGER NOT NULL,
    "unitCostMilli" INTEGER,

    CONSTRAINT "SaleLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleVoid" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedBy" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleVoid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HeldSale" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "cart" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HeldSale_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Sale_shiftId_idx" ON "Sale"("shiftId");

-- CreateIndex
CREATE INDEX "Sale_branchId_at_idx" ON "Sale"("branchId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "Sale_branchId_number_key" ON "Sale"("branchId", "number");

-- CreateIndex
CREATE INDEX "SaleLine_saleId_idx" ON "SaleLine"("saleId");

-- CreateIndex
CREATE INDEX "SaleLine_itemId_idx" ON "SaleLine"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "SaleVoid_saleId_key" ON "SaleVoid"("saleId");

-- CreateIndex
CREATE INDEX "HeldSale_branchId_employeeId_idx" ON "HeldSale"("branchId", "employeeId");

-- AddForeignKey
ALTER TABLE "SaleLine" ADD CONSTRAINT "SaleLine_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleVoid" ADD CONSTRAINT "SaleVoid_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────────── Integrity ─────────────
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_amounts" CHECK ("subtotal" >= 0 AND "discount" >= 0 AND "total" >= 0 AND "total" = "subtotal" - "discount");
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_bp_range" CHECK ("discountBp" BETWEEN 0 AND 10000 AND "taxBp" BETWEEN 0 AND 10000);
ALTER TABLE "SaleLine" ADD CONSTRAINT "SaleLine_qty_positive" CHECK ("qty" > 0 AND "qtyBase" > 0);
ALTER TABLE "SaleLine" ADD CONSTRAINT "SaleLine_amounts" CHECK ("unitPrice" >= 0 AND "lineTotal" >= 0 AND "discountBp" BETWEEN 0 AND 10000);

-- ───────────── Append-only ─────────────
CREATE TRIGGER "Sale_append_only" BEFORE UPDATE OR DELETE ON "Sale" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "Sale_no_truncate" BEFORE TRUNCATE ON "Sale" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "SaleLine_append_only" BEFORE UPDATE OR DELETE ON "SaleLine" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "SaleLine_no_truncate" BEFORE TRUNCATE ON "SaleLine" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "SaleVoid_append_only" BEFORE UPDATE OR DELETE ON "SaleVoid" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "SaleVoid_no_truncate" BEFORE TRUNCATE ON "SaleVoid" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "Sale", "SaleLine", "SaleVoid" FROM pos_app;
  END IF;
END
$$;
