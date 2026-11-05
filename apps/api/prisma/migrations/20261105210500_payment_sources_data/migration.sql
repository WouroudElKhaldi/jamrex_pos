-- Payment sources every branch starts with (editable later), and the extra expense categories
-- a shop actually pays: rent, salaries, phone and internet, taxes and fees, and goods.

INSERT INTO "CashPlace" ("id", "branchId", "kind", "nameAr", "nameEn")
SELECT 'cp_bank_' || "id", "id", 'BANK', 'البنك', 'Bank' FROM "Branch";
INSERT INTO "CashPlace" ("id", "branchId", "kind", "nameAr", "nameEn")
SELECT 'cp_wallet_' || "id", "id", 'WALLET', 'ويش / OMT', 'Whish / OMT' FROM "Branch";
INSERT INTO "CashPlace" ("id", "branchId", "kind", "nameAr", "nameEn")
SELECT 'cp_owner_' || "id", "id", 'OWNER', 'من جيبة المالك', 'Owner paid personally' FROM "Branch";

INSERT INTO "ExpenseCategory" ("id", "nameAr", "nameEn", "sortOrder", "kind") VALUES
  ('ec_rent', 'إيجار', 'Rent', 10, 'EXPENSE'),
  ('ec_salaries', 'رواتب', 'Salaries', 11, 'EXPENSE'),
  ('ec_phone', 'تلفون وإنترنت', 'Phone & internet', 12, 'EXPENSE'),
  ('ec_taxes', 'ضرايب ورسوم', 'Taxes & fees', 13, 'EXPENSE'),
  ('ec_marketing', 'إعلانات', 'Marketing', 14, 'EXPENSE'),
  ('ec_goods', 'دفعة بضاعة', 'Payment for goods', 0, 'GOODS')
ON CONFLICT ("id") DO NOTHING;
