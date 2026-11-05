-- CreateEnum
CREATE TYPE "BundleMode" AS ENUM ('PREPACKED', 'ASSEMBLED');

-- CreateEnum
CREATE TYPE "PackKind" AS ENUM ('UNIT', 'CARTON', 'OTHER');

-- CreateEnum
CREATE TYPE "RateEventKind" AS ENUM ('SET', 'CONFIRM');

-- CreateEnum
CREATE TYPE "LocationKind" AS ENUM ('BACKROOM', 'FLOOR', 'VAN', 'OTHER');

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sourceKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Item" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "sizeAr" TEXT NOT NULL DEFAULT '',
    "sizeEn" TEXT NOT NULL DEFAULT '',
    "variantAr" TEXT NOT NULL DEFAULT '',
    "variantEn" TEXT NOT NULL DEFAULT '',
    "categoryId" TEXT,
    "imageUrl" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "trackStock" BOOLEAN NOT NULL DEFAULT true,
    "lowStockLevel" INTEGER,
    "bundleMode" "BundleMode",
    "searchText" TEXT NOT NULL DEFAULT '',
    "sourceKey" TEXT,
    "namesLocked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pack" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "kind" "PackKind" NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "qtyBase" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Pack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Barcode" (
    "code" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Barcode_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "BundlePart" (
    "bundleId" TEXT NOT NULL,
    "partId" TEXT NOT NULL,
    "qtyBase" INTEGER NOT NULL,

    CONSTRAINT "BundlePart_pkey" PRIMARY KEY ("bundleId","partId")
);

-- CreateTable
CREATE TABLE "PriceList" (
    "id" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "isRetail" BOOLEAN NOT NULL DEFAULT false,
    "discountBp" INTEGER NOT NULL DEFAULT 0,
    "minQtyBase" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceChange" (
    "id" BIGSERIAL NOT NULL,
    "packId" TEXT NOT NULL,
    "priceListId" TEXT NOT NULL,
    "amount" INTEGER,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT 'manual',
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostChange" (
    "id" BIGSERIAL NOT NULL,
    "itemId" TEXT NOT NULL,
    "costMilli" INTEGER NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "reason" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CostChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateChange" (
    "id" BIGSERIAL NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "perBaseMajor" INTEGER NOT NULL,
    "kind" "RateEventKind" NOT NULL DEFAULT 'SET',
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "kind" "LocationKind" NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "employeeId" TEXT,
    "isSalesDefault" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_sourceKey_key" ON "Category"("sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "Item_code_key" ON "Item"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Item_sourceKey_key" ON "Item"("sourceKey");

-- CreateIndex
CREATE INDEX "Item_categoryId_idx" ON "Item"("categoryId");

-- CreateIndex
CREATE INDEX "Item_active_idx" ON "Item"("active");

-- CreateIndex
CREATE UNIQUE INDEX "Pack_itemId_qtyBase_key" ON "Pack"("itemId", "qtyBase");

-- CreateIndex
CREATE INDEX "Barcode_packId_idx" ON "Barcode"("packId");

-- CreateIndex
CREATE INDEX "PriceChange_packId_priceListId_id_idx" ON "PriceChange"("packId", "priceListId", "id");

-- CreateIndex
CREATE INDEX "CostChange_itemId_id_idx" ON "CostChange"("itemId", "id");

-- CreateIndex
CREATE INDEX "RateChange_currencyCode_id_idx" ON "RateChange"("currencyCode", "id");

-- CreateIndex
CREATE INDEX "Location_branchId_idx" ON "Location"("branchId");

-- AddForeignKey
ALTER TABLE "Item" ADD CONSTRAINT "Item_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pack" ADD CONSTRAINT "Pack_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Barcode" ADD CONSTRAINT "Barcode_packId_fkey" FOREIGN KEY ("packId") REFERENCES "Pack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BundlePart" ADD CONSTRAINT "BundlePart_bundleId_fkey" FOREIGN KEY ("bundleId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BundlePart" ADD CONSTRAINT "BundlePart_partId_fkey" FOREIGN KEY ("partId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceChange" ADD CONSTRAINT "PriceChange_packId_fkey" FOREIGN KEY ("packId") REFERENCES "Pack"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceChange" ADD CONSTRAINT "PriceChange_priceListId_fkey" FOREIGN KEY ("priceListId") REFERENCES "PriceList"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostChange" ADD CONSTRAINT "CostChange_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────────── Integrity ─────────────
ALTER TABLE "Pack" ADD CONSTRAINT "Pack_qtyBase_positive" CHECK ("qtyBase" >= 1);
ALTER TABLE "BundlePart" ADD CONSTRAINT "BundlePart_qty_positive" CHECK ("qtyBase" >= 1);
ALTER TABLE "BundlePart" ADD CONSTRAINT "BundlePart_not_self" CHECK ("bundleId" <> "partId");
ALTER TABLE "PriceChange" ADD CONSTRAINT "PriceChange_amount_nonneg" CHECK ("amount" IS NULL OR "amount" >= 0);
ALTER TABLE "CostChange" ADD CONSTRAINT "CostChange_cost_nonneg" CHECK ("costMilli" >= 0);
ALTER TABLE "RateChange" ADD CONSTRAINT "RateChange_rate_positive" CHECK ("perBaseMajor" > 0);
ALTER TABLE "PriceList" ADD CONSTRAINT "PriceList_discount_range" CHECK ("discountBp" BETWEEN 0 AND 10000);
ALTER TABLE "Item" ADD CONSTRAINT "Item_lowStock_nonneg" CHECK ("lowStockLevel" IS NULL OR "lowStockLevel" >= 0);
CREATE UNIQUE INDEX "PriceList_one_retail" ON "PriceList" ("isRetail") WHERE "isRetail";
CREATE UNIQUE INDEX "Location_one_sales_default" ON "Location" ("branchId") WHERE "isSalesDefault";

-- ───────────── Append-only ─────────────
CREATE TRIGGER "PriceChange_append_only" BEFORE UPDATE OR DELETE ON "PriceChange" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "PriceChange_no_truncate" BEFORE TRUNCATE ON "PriceChange" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "CostChange_append_only" BEFORE UPDATE OR DELETE ON "CostChange" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "CostChange_no_truncate" BEFORE TRUNCATE ON "CostChange" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "RateChange_append_only" BEFORE UPDATE OR DELETE ON "RateChange" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "RateChange_no_truncate" BEFORE TRUNCATE ON "RateChange" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "PriceChange", "CostChange", "RateChange" FROM pos_app;
  END IF;
END
$$;

-- ───────────── Starting data ─────────────
-- the retail price list always exists
INSERT INTO "PriceList" ("id", "nameAr", "nameEn", "isRetail") VALUES ('retail', 'مفرّق', 'Retail', true);

-- every existing branch gets a back room and a shop floor (sales take stock from the floor)
INSERT INTO "Location" ("id", "branchId", "kind", "nameAr", "nameEn", "isSalesDefault")
SELECT 'loc_floor_' || "id", "id", 'FLOOR', 'المحل', 'Shop floor', true FROM "Branch";
INSERT INTO "Location" ("id", "branchId", "kind", "nameAr", "nameEn", "isSalesDefault")
SELECT 'loc_back_' || "id", "id", 'BACKROOM', 'المستودع', 'Back room', false FROM "Branch";
