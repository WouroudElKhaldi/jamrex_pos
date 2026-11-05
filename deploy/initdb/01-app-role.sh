#!/bin/sh
# Runs once, when the database volume is first created.
# Creates the least-privileged login the API uses. Its table rights are granted by the
# `least_privilege` migration, so they always match the current schema.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$APP_DB_PASSWORD" <<'SQL'
CREATE ROLE pos_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
REVOKE ALL ON DATABASE pos FROM PUBLIC;
GRANT CONNECT ON DATABASE pos TO pos_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
