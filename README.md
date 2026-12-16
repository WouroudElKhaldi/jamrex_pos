# POS & Cash Book

An Arabic-first point-of-sale and cash-book system for retail and wholesale stores, installed per store.
First store: Jamrex Miniyeh. Product design: [DESIGN.md](DESIGN.md). Security model: [SECURITY.md](SECURITY.md).

**What works today:**

- **Till:** barcode scanning, cart, discounts, coupons, held sales, retail and wholesale prices, split payment in dollars and Lebanese pounds with change, receipts.
- **Stock:** cartons and loose units by location, goods received, corrections, transfers, stocktakes, low-stock lists, barcode labels.
- **Money:** cash drawers with shifts, expenses and income, transfers, statements, daily exchange rate, end-of-day report.
- **People:** customers and their debts, suppliers, purchases, purchase orders and returns, quotations and invoices.
- **Vans:** reps sell from their own van stock, with live tracking during a trip.
- **Control:** dynamic roles and permissions, an audit log of every change, reports with Excel and CSV export, a phone app (PWA), nightly backups.

Where the work stands, page by page: [HANDOFF.md](HANDOFF.md).

## Screenshots

All names, orders and numbers here are sample data.

<p align="center">
  <img src="docs/screenshots/sell-laptop.webp" width="74%" alt="The till on a laptop" />
  <img src="docs/screenshots/sell-phone.webp" width="22%" alt="The till on a phone" />
</p>

<p align="center">
  <img src="docs/screenshots/today-laptop.webp" width="74%" alt="Today in the shop on a laptop" />
  <img src="docs/screenshots/today-phone.webp" width="22%" alt="Today in the shop on a phone" />
</p>

<p align="center">
  <img src="docs/screenshots/sell-arabic-laptop.webp" width="74%" alt="The till in Arabic on a laptop" />
  <img src="docs/screenshots/sell-arabic-phone.webp" width="22%" alt="The till in Arabic on a phone" />
</p>

## Layout

```
packages/shared   permission catalogue + resolver, zod schemas, API types, presets   (used by both apps)
apps/api          NestJS API · Prisma · PostgreSQL
  src/core          request context, errors, validation, CSRF, password hashing, tokens, Prisma
  src/modules       auth · access (roles, employees) · business · catalogue · stock · sales · cash · customers
                    suppliers · vans · rates · reports · push · settings · setup · audit · system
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
