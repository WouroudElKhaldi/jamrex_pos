-- The customer's name as the cashier typed it (optional), printed on the receipt.
ALTER TABLE "Sale" ADD COLUMN "customerName" TEXT NOT NULL DEFAULT '';
