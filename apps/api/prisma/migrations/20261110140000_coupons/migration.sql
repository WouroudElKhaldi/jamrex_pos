-- ───────────── Coupons: a code that takes a % or an amount off the cart ─────────────
CREATE TYPE "CouponKind" AS ENUM ('PERCENT', 'AMOUNT');

CREATE TABLE "Coupon" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "kind" "CouponKind" NOT NULL,
    "value" INTEGER NOT NULL,
    "minTotal" INTEGER NOT NULL DEFAULT 0,
    "startsOn" TEXT,
    "endsOn" TEXT,
    "maxUses" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "actorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_value_positive" CHECK ("value" > 0);
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_percent_range" CHECK ("kind" <> 'PERCENT' OR "value" <= 10000);

-- the coupon a sale used, its code then, and what it took off (part of "discount")
ALTER TABLE "Sale" ADD COLUMN "couponId" TEXT;
ALTER TABLE "Sale" ADD COLUMN "couponCode" TEXT;
ALTER TABLE "Sale" ADD COLUMN "couponOff" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "Sale_couponId_idx" ON "Sale"("couponId");
