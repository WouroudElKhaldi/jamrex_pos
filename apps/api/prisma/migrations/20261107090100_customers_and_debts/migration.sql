-- ───────────── Customers ─────────────
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "searchName" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "taxNumber" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "creditLimit" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Customer_branchId_searchName_idx" ON "Customer"("branchId", "searchName");

-- ───────────── The debt ledger ─────────────
CREATE TYPE "DebtMoveKind" AS ENUM ('OPENING', 'SALE', 'PAYMENT', 'RETURN', 'VOID', 'WRITE_OFF');

CREATE TABLE "DebtMove" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "kind" "DebtMoveKind" NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,

    CONSTRAINT "DebtMove_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DebtMove_customerId_id_idx" ON "DebtMove"("customerId", "id");
CREATE INDEX "DebtMove_refType_refId_idx" ON "DebtMove"("refType", "refId");

CREATE TABLE "DebtPayment" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "customerId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "cashPlaceId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "rates" JSONB NOT NULL,
    "tendered" JSONB NOT NULL,
    "change" JSONB NOT NULL,
    "roundingMilli" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "clientRef" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DebtPayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DebtPayment_clientRef_key" ON "DebtPayment"("clientRef");
CREATE UNIQUE INDEX "DebtPayment_branchId_number_key" ON "DebtPayment"("branchId", "number");
CREATE INDEX "DebtPayment_customerId_idx" ON "DebtPayment"("customerId");
CREATE INDEX "DebtPayment_employeeId_at_idx" ON "DebtPayment"("employeeId", "at");
CREATE INDEX "DebtPayment_shiftId_idx" ON "DebtPayment"("shiftId");

-- ───────────── Sales: who bought, what stayed on account, where the stock left from ─────────────
ALTER TABLE "Sale"
    ADD COLUMN "customerId" TEXT,
    ADD COLUMN "locationId" TEXT,
    ADD COLUMN "creditAmount" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "Sale_customerId_idx" ON "Sale"("customerId");
CREATE INDEX "Sale_employeeId_at_idx" ON "Sale"("employeeId", "at");

ALTER TABLE "SaleReturn" ADD COLUMN "creditAmount" INTEGER NOT NULL DEFAULT 0;

-- ───────────── Append-only ─────────────
-- Debts are never edited: a mistake is corrected with a new movement.
CREATE TRIGGER "DebtMove_append_only" BEFORE UPDATE OR DELETE ON "DebtMove" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "DebtMove_no_truncate" BEFORE TRUNCATE ON "DebtMove" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "DebtPayment_append_only" BEFORE UPDATE OR DELETE ON "DebtPayment" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "DebtPayment_no_truncate" BEFORE TRUNCATE ON "DebtPayment" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "DebtMove" FROM pos_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON "DebtPayment" FROM pos_app;
  END IF;
END
$$;

-- ───────────── Starter roles ─────────────
-- A rep sells from the van, keeps a drawer and collects debts. Existing installs get on the starter
-- role what new installs get. Stores that changed the role keep their changes: this only adds.
INSERT INTO "RolePermission" ("roleId", "key", "scope")
SELECT r."id", k.key, k.scope::"PermissionScope"
FROM "Role" r CROSS JOIN (VALUES
    ('sell', 'BRANCH'),
    ('sales.view', 'OWN'),
    ('drawer.open', 'BRANCH'),
    ('drawer.close', 'OWN'),
    ('customers.edit', 'BRANCH'),
    ('debt.collect', 'BRANCH')
) AS k(key, scope)
WHERE r."template" = 'sales_rep'
ON CONFLICT DO NOTHING;
