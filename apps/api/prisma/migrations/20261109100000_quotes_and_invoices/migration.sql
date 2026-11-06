-- ───────────── Quotations: a priced offer; no stock or cash moves ─────────────
CREATE TYPE "QuoteStatus" AS ENUM ('OPEN', 'ACCEPTED', 'CANCELLED');

CREATE TABLE "Quote" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT NOT NULL DEFAULT '',
    "priceListId" TEXT NOT NULL,
    "taxBp" INTEGER NOT NULL DEFAULT 0,
    "subtotal" INTEGER NOT NULL,
    "discount" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "discountBp" INTEGER NOT NULL DEFAULT 0,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "status" "QuoteStatus" NOT NULL DEFAULT 'OPEN',
    "saleId" TEXT,
    "closedById" TEXT,
    "closedByName" TEXT,
    "closedAt" TIMESTAMP(3),
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Quote_branchId_number_key" ON "Quote"("branchId", "number");
CREATE INDEX "Quote_branchId_at_idx" ON "Quote"("branchId", "at");
CREATE INDEX "Quote_customerId_idx" ON "Quote"("customerId");

CREATE TABLE "QuoteLine" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "qtyBase" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "discountBp" INTEGER NOT NULL DEFAULT 0,
    "lineTotal" INTEGER NOT NULL,

    CONSTRAINT "QuoteLine_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "QuoteLine_quoteId_idx" ON "QuoteLine"("quoteId");
ALTER TABLE "QuoteLine" ADD CONSTRAINT "QuoteLine_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- the quote's lines never change once written
CREATE TRIGGER "QuoteLine_append_only" BEFORE UPDATE OR DELETE ON "QuoteLine" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "QuoteLine_no_truncate" BEFORE TRUNCATE ON "QuoteLine" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

-- ───────────── Invoices: the formal tax document for a sale, once per sale ─────────────
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "saleId" TEXT NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerAddress" TEXT NOT NULL DEFAULT '',
    "customerPhone" TEXT NOT NULL DEFAULT '',
    "customerTaxNumber" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Invoice_branchId_number_key" ON "Invoice"("branchId", "number");
CREATE UNIQUE INDEX "Invoice_saleId_key" ON "Invoice"("saleId");
CREATE INDEX "Invoice_branchId_at_idx" ON "Invoice"("branchId", "at");

CREATE TRIGGER "Invoice_append_only" BEFORE UPDATE OR DELETE ON "Invoice" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "Invoice_no_truncate" BEFORE TRUNCATE ON "Invoice" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "QuoteLine" FROM pos_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON "Invoice" FROM pos_app;
  END IF;
END
$$;
