-- CreateEnum
CREATE TYPE "CashPlaceKind" AS ENUM ('DRAWER', 'SAFE', 'HEAD_OFFICE');

-- CreateEnum
CREATE TYPE "ShiftStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "CashMoveKind" AS ENUM ('COUNT_DIFF', 'OPENING', 'SALE', 'CHANGE', 'REFUND', 'EXPENSE', 'OTHER_INCOME', 'TRANSFER', 'DEBT_PAYMENT', 'ADVANCE', 'ADVANCE_REPAY', 'SUPPLIER_PAYMENT');

-- CreateEnum
CREATE TYPE "ReviewDecision" AS ENUM ('APPROVED', 'REJECTED', 'QUESTION');

-- CreateTable
CREATE TABLE "CashPlace" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "kind" "CashPlaceKind" NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashPlace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shift" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "cashPlaceId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "status" "ShiftStatus" NOT NULL DEFAULT 'OPEN',
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "closedByName" TEXT,

    CONSTRAINT "Shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashMove" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branchId" TEXT NOT NULL,
    "cashPlaceId" TEXT NOT NULL,
    "shiftId" TEXT,
    "currency" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "kind" "CashMoveKind" NOT NULL,
    "rateUsed" INTEGER NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "groupId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,

    CONSTRAINT "CashMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrawerCount" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "counted" BIGINT NOT NULL,
    "expected" BIGINT NOT NULL,
    "denominations" JSONB,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrawerCount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "categoryId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "rateUsed" INTEGER NOT NULL,
    "cashPlaceId" TEXT NOT NULL,
    "shiftId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseReview" (
    "id" BIGSERIAL NOT NULL,
    "expenseId" TEXT NOT NULL,
    "decision" "ReviewDecision" NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CashPlace_branchId_idx" ON "CashPlace"("branchId");

-- CreateIndex
CREATE INDEX "Shift_employeeId_status_idx" ON "Shift"("employeeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Shift_branchId_number_key" ON "Shift"("branchId", "number");

-- CreateIndex
CREATE INDEX "CashMove_cashPlaceId_currency_idx" ON "CashMove"("cashPlaceId", "currency");

-- CreateIndex
CREATE INDEX "CashMove_shiftId_idx" ON "CashMove"("shiftId");

-- CreateIndex
CREATE INDEX "CashMove_refType_refId_idx" ON "CashMove"("refType", "refId");

-- CreateIndex
CREATE INDEX "CashMove_at_idx" ON "CashMove"("at");

-- CreateIndex
CREATE INDEX "DrawerCount_shiftId_idx" ON "DrawerCount"("shiftId");

-- CreateIndex
CREATE INDEX "Expense_branchId_at_idx" ON "Expense"("branchId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_branchId_number_key" ON "Expense"("branchId", "number");

-- CreateIndex
CREATE INDEX "ExpenseReview_expenseId_id_idx" ON "ExpenseReview"("expenseId", "id");

-- AddForeignKey
ALTER TABLE "DrawerCount" ADD CONSTRAINT "DrawerCount_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseReview" ADD CONSTRAINT "ExpenseReview_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────────── Integrity ─────────────
ALTER TABLE "CashMove" ADD CONSTRAINT "CashMove_amount_nonzero" CHECK ("amount" <> 0);
ALTER TABLE "CashMove" ADD CONSTRAINT "CashMove_rate_positive" CHECK ("rateUsed" > 0);
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_rate_positive" CHECK ("rateUsed" > 0);
ALTER TABLE "DrawerCount" ADD CONSTRAINT "DrawerCount_counted_nonneg" CHECK ("counted" >= 0);
ALTER TABLE "DrawerCount" ADD CONSTRAINT "DrawerCount_stage" CHECK ("stage" IN ('OPEN', 'CLOSE'));
-- one open shift per drawer, and one per person
CREATE UNIQUE INDEX "Shift_one_open_per_drawer" ON "Shift" ("cashPlaceId") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "Shift_one_open_per_employee" ON "Shift" ("employeeId") WHERE "status" = 'OPEN';

-- ───────────── Append-only ─────────────
CREATE TRIGGER "CashMove_append_only" BEFORE UPDATE OR DELETE ON "CashMove" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "CashMove_no_truncate" BEFORE TRUNCATE ON "CashMove" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "DrawerCount_append_only" BEFORE UPDATE OR DELETE ON "DrawerCount" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "DrawerCount_no_truncate" BEFORE TRUNCATE ON "DrawerCount" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "Expense_append_only" BEFORE UPDATE OR DELETE ON "Expense" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "Expense_no_truncate" BEFORE TRUNCATE ON "Expense" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "ExpenseReview_append_only" BEFORE UPDATE OR DELETE ON "ExpenseReview" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "ExpenseReview_no_truncate" BEFORE TRUNCATE ON "ExpenseReview" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "CashMove", "DrawerCount", "Expense", "ExpenseReview" FROM pos_app;
  END IF;
END
$$;

-- ───────────── Starting data ─────────────
INSERT INTO "CashPlace" ("id", "branchId", "kind", "nameAr", "nameEn")
SELECT 'cp_drawer1_' || "id", "id", 'DRAWER', 'صندوق ١', 'Drawer 1' FROM "Branch";
INSERT INTO "CashPlace" ("id", "branchId", "kind", "nameAr", "nameEn")
SELECT 'cp_safe_' || "id", "id", 'SAFE', 'الخزنة', 'Safe' FROM "Branch";
INSERT INTO "CashPlace" ("id", "branchId", "kind", "nameAr", "nameEn")
SELECT 'cp_ho_' || "id", "id", 'HEAD_OFFICE', 'الإدارة', 'Head office' FROM "Branch";

INSERT INTO "ExpenseCategory" ("id", "nameAr", "nameEn", "sortOrder") VALUES
  ('ec_generator', 'مازوت الموتور', 'Generator fuel', 1),
  ('ec_electricity', 'كهربا', 'Electricity', 2),
  ('ec_water', 'مي', 'Water', 3),
  ('ec_transport', 'نقل', 'Transport', 4),
  ('ec_maintenance', 'صيانة', 'Maintenance', 5),
  ('ec_cleaning', 'مواد تنظيف', 'Cleaning supplies', 6),
  ('ec_hospitality', 'ضيافة', 'Hospitality', 7),
  ('ec_other', 'غير ذلك', 'Other', 99);
