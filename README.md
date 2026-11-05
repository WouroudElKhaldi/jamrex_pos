# POS & Cash Book

An Arabic-first point-of-sale and cash-book system for retail and wholesale stores, installed per store.
First store: Jamrex Miniyeh. Product design: [DESIGN.md](DESIGN.md). Security model: [SECURITY.md](SECURITY.md).

**Status: Phase 0 (foundation).** Setup wizard, sign-in, employees, dynamic roles and permissions,
business / branch / currency settings, audit log, install bundle with nightly backups.
The till, products, stock and cash arrive in Phase 1.

## Layout

```
packages/shared   permission catalogue + resolver, zod schemas, API types, presets   (used by both apps)
apps/api          NestJS API · Prisma · PostgreSQL
  src/core          request context, errors, validation, CSRF, password hashing, tokens, Prisma
  src/modules       auth · access (roles, employees) · business · setup · audit · system
  prisma/           schema + migrations (append-only trigger, least-privilege role)
apps/web          React + Vite · Tailwind · React Router · TanStack Query
  src/i18n          ar.ts (primary) and en.ts (same keys, enforced by TypeScript)
  src/ui            component kit (design tokens, RTL-safe)
  src/app           session, gates, shell, theme
  src/features      one folder per screen area
deploy/           Dockerfile, docker-compose, Caddyfile, install.sh, backup.sh
dev/              embedded Postgres for development, dev notes
```

## Rules the code follows

- **Every route is protected by default.** `@Public()` opts out; `@RequirePermission(...)` names what's needed.
- **Every input is validated** with the shared zod schema before it reaches a service; unknown fields are dropped.
- **Every change is audited** inside the same database transaction as the change itself.
- **Services throw `AppError(code)` only.** Codes are stable; the web app translates them. Internals never reach the client.
- **Money and limits are integers** (minor units, basis points). No floating point between the screen and the database.
- **Arabic first.** New text goes into `ar.ts` first; the build fails until `en.ts` has it too.

## Develop

See [dev/README.md](dev/README.md).

## Install for a store

```bash
cd deploy
./install.sh pos.example.com     # cloud server with a domain
./install.sh --lan               # mini-PC in the shop
```
