-- Vans and live van tracking: vans, trips, the positions a distributor's phone sends during a
-- trip, and the distributor's on-screen consent to be tracked.

CREATE TABLE "Van" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "plate" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Van_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Van_branchId_idx" ON "Van"("branchId");

CREATE TABLE "VanTrip" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "vanId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "destination" TEXT NOT NULL DEFAULT '',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "endedById" TEXT,
    "endedByName" TEXT,

    CONSTRAINT "VanTrip_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "VanTrip_branchId_startedAt_idx" ON "VanTrip"("branchId", "startedAt");
CREATE INDEX "VanTrip_vanId_startedAt_idx" ON "VanTrip"("vanId", "startedAt");
CREATE INDEX "VanTrip_employeeId_startedAt_idx" ON "VanTrip"("employeeId", "startedAt");
ALTER TABLE "VanTrip" ADD CONSTRAINT "VanTrip_vanId_fkey" FOREIGN KEY ("vanId") REFERENCES "Van"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- one open trip per van, and per driver
CREATE UNIQUE INDEX "VanTrip_open_van_key" ON "VanTrip"("vanId") WHERE "endedAt" IS NULL;
CREATE UNIQUE INDEX "VanTrip_open_driver_key" ON "VanTrip"("employeeId") WHERE "endedAt" IS NULL;

CREATE TABLE "VanPosition" (
    "id" BIGSERIAL NOT NULL,
    "tripId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "speed" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,

    CONSTRAINT "VanPosition_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VanPosition_lat_check" CHECK ("lat" BETWEEN -90 AND 90),
    CONSTRAINT "VanPosition_lng_check" CHECK ("lng" BETWEEN -180 AND 180)
);
CREATE INDEX "VanPosition_tripId_at_idx" ON "VanPosition"("tripId", "at");
CREATE INDEX "VanPosition_savedAt_idx" ON "VanPosition"("savedAt");
ALTER TABLE "VanPosition" ADD CONSTRAINT "VanPosition_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "VanTrip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "TrackingConsent" (
    "id" BIGSERIAL NOT NULL,
    "employeeId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT NOT NULL DEFAULT '',
    "userAgent" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "TrackingConsent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TrackingConsent_employeeId_version_idx" ON "TrackingConsent"("employeeId", "version");

-- ───────────── Append-only ─────────────
-- Consent records are never changed or removed.
CREATE TRIGGER "TrackingConsent_append_only" BEFORE UPDATE OR DELETE ON "TrackingConsent" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "TrackingConsent_no_truncate" BEFORE TRUNCATE ON "TrackingConsent" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

-- Positions are never changed. Retention: a position may be deleted only once it is older than
-- 90 days (the API purges them daily); younger ones can't be removed, not even by the API.
CREATE OR REPLACE FUNCTION van_position_retention() RETURNS trigger AS $$
BEGIN
  -- savedAt is the server's clock (the phone's own "at" is not trusted for this)
  IF TG_OP = 'DELETE' AND OLD."savedAt" < (now() AT TIME ZONE 'UTC') - INTERVAL '90 days' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'VanPosition is append-only: % is not allowed (deletes only after 90 days)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "VanPosition_append_only" BEFORE UPDATE OR DELETE ON "VanPosition" FOR EACH ROW EXECUTE FUNCTION van_position_retention();
CREATE TRIGGER "VanPosition_no_truncate" BEFORE TRUNCATE ON "VanPosition" FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "TrackingConsent" FROM pos_app;
    -- DELETE stays granted on VanPosition for the retention purge; the trigger limits it to old rows
    REVOKE UPDATE, TRUNCATE ON "VanPosition" FROM pos_app;
  END IF;
END
$$;

-- ───────────── Starter roles ─────────────
-- Existing installs get the new permissions on the starter roles that new installs get them on.
INSERT INTO "RolePermission" ("roleId", "key", "scope")
SELECT "id", 'vans.track_self', 'BRANCH'::"PermissionScope" FROM "Role" WHERE "template" = 'sales_rep'
ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId", "key", "scope")
SELECT r."id", k.key, 'ALL'::"PermissionScope" FROM "Role" r CROSS JOIN (VALUES ('vans.manage'), ('vans.track_self'), ('vans.view_map')) AS k(key)
WHERE r."template" = 'manager'
ON CONFLICT DO NOTHING;
