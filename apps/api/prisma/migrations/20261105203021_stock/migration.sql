-- CreateEnum
CREATE TYPE "StockForm" AS ENUM ('SEALED', 'LOOSE');

-- CreateEnum
CREATE TYPE "StockMoveKind" AS ENUM ('OPENING', 'RECEIVE', 'SALE', 'RETURN', 'VOID', 'ADJUST', 'TRANSFER', 'REPACK', 'DELIVERY');

-- CreateEnum
CREATE TYPE "StockCountStatus" AS ENUM ('OPEN', 'APPROVED', 'CANCELLED');

-- CreateTable
CREATE TABLE "NumberSequence" (
    "key" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "NumberSequence_pkey" PRIMARY KEY ("key","branchId")
);

-- CreateTable
CREATE TABLE "StockMove" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branchId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "form" "StockForm" NOT NULL,
    "qtyBase" INTEGER NOT NULL,
    "kind" "StockMoveKind" NOT NULL,
    "unitCostMilli" INTEGER,
    "reason" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "refType" TEXT,
    "refId" TEXT,
    "groupId" TEXT,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,

    CONSTRAINT "StockMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceipt" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "source" TEXT NOT NULL DEFAULT '',
    "reference" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "qtyPacks" INTEGER NOT NULL,
    "qtyBase" INTEGER NOT NULL,
    "locationId" TEXT NOT NULL,
    "form" "StockForm" NOT NULL,
    "unitCostMilli" INTEGER NOT NULL,

    CONSTRAINT "GoodsReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockCount" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "status" "StockCountStatus" NOT NULL DEFAULT 'OPEN',
    "note" TEXT NOT NULL DEFAULT '',
    "startedById" TEXT NOT NULL,
    "startedBy" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "StockCount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockCountLine" (
    "countId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "form" "StockForm" NOT NULL,
    "counted" INTEGER NOT NULL,
    "expected" INTEGER NOT NULL,
    "countedBy" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockCountLine_pkey" PRIMARY KEY ("countId","itemId","form")
);

-- CreateIndex
CREATE INDEX "StockMove_itemId_locationId_form_idx" ON "StockMove"("itemId", "locationId", "form");

-- CreateIndex
CREATE INDEX "StockMove_locationId_idx" ON "StockMove"("locationId");

-- CreateIndex
CREATE INDEX "StockMove_refType_refId_idx" ON "StockMove"("refType", "refId");

-- CreateIndex
CREATE INDEX "StockMove_at_idx" ON "StockMove"("at");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_branchId_number_key" ON "GoodsReceipt"("branchId", "number");

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoodsReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockCountLine" ADD CONSTRAINT "StockCountLine_countId_fkey" FOREIGN KEY ("countId") REFERENCES "StockCount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───────────── Integrity ─────────────
ALTER TABLE "StockMove" ADD CONSTRAINT "StockMove_qty_nonzero" CHECK ("qtyBase" <> 0);
ALTER TABLE "StockMove" ADD CONSTRAINT "StockMove_cost_nonneg" CHECK ("unitCostMilli" IS NULL OR "unitCostMilli" >= 0);
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GRL_qty_positive" CHECK ("qtyPacks" > 0 AND "qtyBase" > 0);
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GRL_cost_nonneg" CHECK ("unitCostMilli" >= 0);
ALTER TABLE "StockCountLine" ADD CONSTRAINT "SCL_counted_nonneg" CHECK ("counted" >= 0);
ALTER TABLE "NumberSequence" ADD CONSTRAINT "NumberSequence_next_positive" CHECK ("next" >= 1);

-- ───────────── Append-only ─────────────
CREATE TRIGGER "StockMove_append_only" BEFORE UPDATE OR DELETE ON "StockMove" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "StockMove_no_truncate" BEFORE TRUNCATE ON "StockMove" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "GoodsReceipt_append_only" BEFORE UPDATE OR DELETE ON "GoodsReceipt" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "GoodsReceipt_no_truncate" BEFORE TRUNCATE ON "GoodsReceipt" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "GoodsReceiptLine_append_only" BEFORE UPDATE OR DELETE ON "GoodsReceiptLine" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "GoodsReceiptLine_no_truncate" BEFORE TRUNCATE ON "GoodsReceiptLine" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "StockMove", "GoodsReceipt", "GoodsReceiptLine" FROM pos_app;
  END IF;
END
$$;
