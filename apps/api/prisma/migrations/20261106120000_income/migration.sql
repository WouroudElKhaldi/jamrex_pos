-- Income: money in that isn't a sale, with categories, into any place.

CREATE TABLE "IncomeCategory" (
    "id" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IncomeCategory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Income" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "categoryId" TEXT,
    "currency" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "rateUsed" INTEGER NOT NULL,
    "cashPlaceId" TEXT NOT NULL,
    "shiftId" TEXT,
    "payer" TEXT NOT NULL DEFAULT '',
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Income_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Income_branchId_number_key" ON "Income"("branchId", "number");
CREATE INDEX "Income_branchId_receivedAt_idx" ON "Income"("branchId", "receivedAt");

-- ───────────── Append-only ─────────────
CREATE TRIGGER "Income_append_only" BEFORE UPDATE OR DELETE ON "Income" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "Income_no_truncate" BEFORE TRUNCATE ON "Income" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "Income" FROM pos_app;
  END IF;
END
$$;

-- ───────────── Starting data ─────────────
INSERT INTO "IncomeCategory" ("id", "nameAr", "nameEn", "sortOrder") VALUES
  ('ic_cartons', 'بيع كراتين فاضية', 'Empty cartons sold', 10),
  ('ic_rebate', 'خصم أو مكافأة من مورّد', 'Supplier rebate', 20),
  ('ic_owner', 'المالك حطّ مصاري', 'Owner put money in', 30),
  ('ic_other', 'غير ذلك', 'Other', 90);
