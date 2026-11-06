-- how long a supplier gives us to pay, and their email
ALTER TABLE "Supplier" ADD COLUMN "paymentTermsDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Supplier" ADD COLUMN "email" TEXT NOT NULL DEFAULT '';
-- a discount the supplier gave on a purchase line (basis points); the line's cost is already net of it
ALTER TABLE "GoodsReceiptLine" ADD COLUMN "discountBp" INTEGER NOT NULL DEFAULT 0;
