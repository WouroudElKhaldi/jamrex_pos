# Handoff: where the POS stands and what's next

Read this first if you are picking the work up in a new session. Kept up to date at the end of every working session.
Last updated: 2026-11-06, branch `phase-1/retail-till`.

## What this is

A point-of-sale system, **installed per store** (own server, own database, licence), sellable to other stores.
First customer: Jamrex, Miniyeh branch (Lebanon). Arabic-first with everyday Lebanese wording; English second.
Two currencies (USD base, LBP rounded to 5,000), dynamic roles and permissions, append-only money and stock ledgers.

Read in this order: `POS-BRIEF.md` (the original brief, may sit outside the repo) → `DESIGN.md` → `SECURITY.md` →
`docs/RETAIL-POS-PAGES.md` (page-by-page review of the reference POS and our plan) → `dev/README.md` (running it, test accounts).

## Hard rules (from the owner)

- **Never modify the e-commerce project** `C:\Users\wouro\Desktop\projects\jamrex_akkar` (read-only: schema, data, code). Catalogue import is one-way via `pg_dump`, re-runnable. Stock is never synced.
- Never print secret values from `.env` or config files.
- Never reset the dev database without asking the owner first.
- Commit only as `wouroudelkhaldi <wouroudelkhaldi@gmail.com>`. No Co-Authored-By, "Generated with" or any AI mention in commits, PRs or files. Small commits: one per page, API module or migration.
- Nothing in the UI should look machine-generated: no sparkles or magic icons, no glowing blobs, no emoji. Plain, professional shop software.
- The sidebar is always on screen: full menu from 768px up, an icon strip below that. No drawer.
- Code: very clean, solid architecture, maximum security (deny-by-default guards, audit in the same transaction, least-privilege DB role).
- Update this file before ending every session.

## Stack and layout

npm workspaces monorepo:
- `packages/shared`: zod schemas, permission catalogue, money maths, API DTO types. **Rebuild after editing:** `npm run build -w @pos/shared` (the API uses the build; the web app reads source through a Vite alias).
- `apps/api`: NestJS 11, Prisma 6, Postgres 18. Modules: auth, access (roles, employees), business (branches, locations, currencies), catalogue, rates, stock, cash, sales (+ returns), reports, audit, setup.
- `apps/web`: React 19, Vite 7, Tailwind 4, React Router 7, TanStack Query. Pages under `src/features/*`, menu in `src/app/nav.tsx`, routes in `src/main.tsx`, text in `src/i18n/ar.ts` + `en.ts` (en is typed against ar).

Run: see `dev/README.md` (db on 5434, API on 127.0.0.1:3101, web on http://localhost:3100). On Windows, stop the API before `prisma generate` (EPERM otherwise).

## Done

Phase 0: setup wizard, sign-in, sessions, roles and permissions, employees, branches, currencies, audit log, account.
Phase 1 so far:
- Products and categories, exchange rate (confirmed daily).
- Stock: levels by location (cartons and loose units), goods received with moving-average cost, corrections, transfers, opening cartons, stocktakes with approval.
- Cash: shifts with blind close, expenses and payments from any source (drawer, safe, owner, bank…), money transfers between places, other income.
- Till (`/sell`, full-screen): scanning, cart, discounts, holds, split payment in USD/LBP with change, receipt and gift receipt printing.
- Sales list with void and returns, end-of-day (Z) report.
- Menu in sections like the reference POS; pages still to come show "soon".
- Stock pages: `/inventory/low`, `/inventory/receipts`, `/inventory/adjustments` (damaged with loss at cost), `/inventory/transfers`,
  `/inventory/counts`, `/products/categories`, `/settings/locations`, `/sales/returns`. Sidebar always visible; no "AI-looking" decoration.
- Finance (2026-11-06): income table + API (`/cash/income`, income categories), cash places create/edit, opening balances,
  transfer history, statements with running balance (`apps/api/src/modules/cash/finance.service.ts`). Transfer rights tightened
  (bank/wallet/owner need cash.safe + cash.pay_other; a drawer without cash.safe can only hand over to the safe).
  Pages `/finance/categories`, `/finance/income`, `/finance/transfers`, `/finance/accounts`, `/finance/statement`: all checked in the browser.
- Barcode labels `/labels`: Code 128 encoder in `packages/shared/src/text/code128.ts` (6 tests pass), thermal 50×30 / 38×25 and A4 3×8.
  Preview checked in the browser (item added, barcode + price render). NOT yet test-printed or scanned with a real scanner.
- Reports (2026-11-06): API `GET /reports/items` (sales per item, voids excluded, returns by return day, cost/margin only with
  reports.margin) and `GET /reports/stock` (opening, received, sold, returned, corrected, closing per item; transfers and opened
  cartons net out). Pages `/reports/sales` (margin %, CSV export with reports.export), `/reports/best-sellers` (by qty or value,
  top 10/20/50), `/reports/stock-history` (with totals row). Checked in the browser; numbers reconcile with the ledgers.

## Git

History was rewritten on 2026-11-06 at the owner's request: only `wouroudelkhaldi`, no co-author lines, small commits.
Everything up to the finance and labels pages is committed; the working tree is clean.
The owner's global `commit-msg` hook rejects any AI attribution in commit messages (and now runs correctly). Never bypass it.

## Next, in order

1. Test-print a label and scan it with a real scanner.
2. Margin by month report `/reports/margin` (still "soon" in the menu); can reuse `/reports/items` per month.
3. Dashboard rebuilt around today (sales, cash, low stock, rate status).
4. Remaining Phase 1 settings: receipt and printing, taxes, document number prefixes, appearance (light/dark/system, compact menu, larger text, per person).
5. Phase 2: customers, suppliers, purchases and purchase orders, quotations, invoices, promotions and coupons, brands, sub-categories, units, attributes.

When a "soon" page gets built, remove its `soon` flag in `src/app/nav.tsx` and add the route in `src/main.tsx`.

## Gotchas

- Dates: DB is pinned to UTC; business days are Beirut days (`dayStart`/`dayAfter` in `apps/api/src/modules/cash/cash.service.ts`).
- Money is integer minor units; costs are milli-minor. Display through `useMoney()`; amounts are wrapped in LTR isolates so signs don't flip in Arabic.
- New money/stock/audit tables need the append-only trigger and REVOKE in their migration.
- Write Python helper scripts to the scratchpad and run them with `python -I`; long inline heredocs trip the shell safety check.
- The dev test-account table is in `dev/README.md` (local dev database only).
- In Git Bash, set `MSYS_NO_PATHCONV=1` before passing `/route` arguments to scripts, or they turn into Windows paths.
- After a Prisma schema change: stop the API, `npm run db:deploy -w @pos/api`, `npx prisma generate` in apps/api, start it again (Windows locks the engine file).
