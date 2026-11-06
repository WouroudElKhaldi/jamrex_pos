-- The wholesale price list: what a distributor charges a supermarket. A pack with no wholesale
-- price sells at its retail price on this list.
INSERT INTO "PriceList" ("id", "nameAr", "nameEn", "isRetail") VALUES ('wholesale', 'جملة', 'Wholesale', false)
ON CONFLICT ("id") DO NOTHING;
