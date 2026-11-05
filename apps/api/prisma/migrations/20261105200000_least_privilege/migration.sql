-- Least privilege for the application's own database login.
--
-- Installs run two roles: the owner (runs migrations and backups) and `pos_app` (what the API
-- connects as). pos_app can read and write ordinary tables but owns nothing, so it can't drop or
-- alter tables or disable triggers. On append-only tables it can only SELECT and INSERT, so history
-- can't be rewritten even by a compromised API process.
--
-- On a dev machine without a pos_app role this migration does nothing.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    GRANT USAGE ON SCHEMA public TO pos_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pos_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pos_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pos_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO pos_app;

    REVOKE UPDATE, DELETE, TRUNCATE ON "AuditEvent" FROM pos_app;
    -- the migrations bookkeeping table is the owner's business only
    REVOKE ALL ON "_prisma_migrations" FROM pos_app;
  END IF;
END
$$;
