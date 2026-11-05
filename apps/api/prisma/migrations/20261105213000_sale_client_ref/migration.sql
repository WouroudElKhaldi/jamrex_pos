-- Idempotency key for checkouts: a retried request finds the first sale instead of making a second.
-- (The Sale table is empty when this runs, so the NOT NULL column needs no default.)
ALTER TABLE "Sale" ADD COLUMN "clientRef" TEXT NOT NULL;
CREATE UNIQUE INDEX "Sale_clientRef_key" ON "Sale"("clientRef");
