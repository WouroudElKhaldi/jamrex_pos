-- ───────────── Price lists for customers ─────────────
-- A customer may buy at a price list (e.g. a supermarket at "wholesale" or its own list): the till
-- offers to switch to it when that customer is picked.
ALTER TABLE "Customer" ADD COLUMN "priceListId" TEXT;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_priceListId_fkey" FOREIGN KEY ("priceListId") REFERENCES "PriceList"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- the order lists are shown in at the till and on the page
ALTER TABLE "PriceList" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
UPDATE "PriceList" SET "sortOrder" = 1 WHERE "id" = 'wholesale';
