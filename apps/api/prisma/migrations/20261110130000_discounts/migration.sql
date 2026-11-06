-- ───────────── Automatic discounts (promotions) ─────────────
-- "10% off cleaning products this week": the till applies the best one to each line by itself.
CREATE TYPE "DiscountScope" AS ENUM ('ALL', 'CATEGORY', 'ITEM');

CREATE TABLE "Discount" (
    "id" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "discountBp" INTEGER NOT NULL,
    "scope" "DiscountScope" NOT NULL,
    "targetId" TEXT,
    "minQtyBase" INTEGER NOT NULL DEFAULT 1,
    "startsOn" TEXT,
    "endsOn" TEXT,
    "retailOnly" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "actorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Discount_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_bp_range" CHECK ("discountBp" BETWEEN 1 AND 10000);
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_min_qty" CHECK ("minQtyBase" >= 1);

-- which automatic discount a sold line got (null: none, or the cashier's own was bigger)
ALTER TABLE "SaleLine" ADD COLUMN "discountId" TEXT;
CREATE INDEX "SaleLine_discountId_idx" ON "SaleLine"("discountId");
