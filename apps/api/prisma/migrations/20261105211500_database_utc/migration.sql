-- The app stores every timestamp in UTC. Database-side defaults (CURRENT_TIMESTAMP, used when a
-- migration back-fills a new column) follow the session time zone, which on a shop PC or a Docker
-- host may be Asia/Beirut: those values would land two or three hours off. Pin the database to UTC
-- so database defaults and app-written times always agree. Local time is applied only for display
-- and for "which day" questions (reports, the morning rate check).
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'UTC');
END
$$;
