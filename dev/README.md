# Development setup

Local development only. Production installs use the Docker bundle in `deploy/`.

## Run

```bash
npm install
npm run db:dev                        # terminal 1: embedded Postgres on localhost:5434
cp apps/api/.env.example apps/api/.env   # then set SESSION_SECRET (48+ random chars)
npm run db:deploy -w @pos/api         # apply migrations
npm run dev:api                       # terminal 2: API on 127.0.0.1:3101
npm run dev:web                       # terminal 3: web on http://localhost:3100 (proxies /api)
```

Open http://localhost:3100. A fresh database opens the setup wizard.

## Test accounts in the local dev database

Created during development on this machine's dev database only (`dev/data`, git-ignored).
Never use these anywhere else.

Open http://localhost:3100 (any browser on this PC). One account per starter role, all branches.

| Role | Name | Username | Password |
|---|---|---|---|
| Owner (مالك) | Owner | `owner` | `Dev-Shop-pass-2026` |
| Manager (مدير) | Sami | `sami` | `Dev-Manager-pass-26` |
| Accountant (محاسب) | Lina | `lina` | `Dev-Accountant-pass-26` |
| Supervisor (مشرف) | Karim | `karim` | `Dev-Supervisor-pass-26` |
| Cashier (كاشير) | Rana | `rana` | `Dev-Cashier-own-2026` |
| Stock keeper (أمين مستودع) | Omar | `omar` | `Dev-Stock-pass-2026` |
| Sales rep (موزّع) | Hadi | `hadi` | `Dev-SalesRep-own-2026` |

Rana and Hadi have set their own passwords. Every other account except `owner` was created (or
reset) by the owner, so its password is **temporary**: the first sign-in asks for a new one. If you change it, update this table.
5 wrong passwords lock an account; the owner unlocks it with Employees → New password.

## Changing the database schema (Windows)

Stop the API before `prisma migrate dev` / `prisma generate`: the running API holds Prisma's
engine file open and Windows refuses to replace it (`EPERM ... query_engine-windows.dll.node`).
After changing `packages/shared`:
- the web app picks it up instantly (Vite compiles the shared source directly);
- the API needs `npm run build:shared`, then a restart (saving any file under `apps/api/src`
  is enough for the watcher). The shared build writes over `dist/` in place, so a running API
  never sees it empty.

## Tests

```bash
npm test          # shared permission resolver + API security primitives
npm run typecheck # all workspaces
```

The checkout is also tested against a real PostgreSQL. It needs a new empty database each time, whose name ends in `_test`:

```bash
createdb pos_test
TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/pos_test npm run test:db -w @pos/api
```
