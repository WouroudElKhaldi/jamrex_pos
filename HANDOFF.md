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
- Dashboard (2026-11-06): built around today, every block by permission: quick actions; net sales vs yesterday, receipts, average basket, returns, margin (reports.margin); sales by hour chart; top 5 today; needs attention (out/low stock); cash today per currency; open drawers; setup steps and backup.
- Catalogue import (2026-11-06): `npm run import:miniyeh -w @pos/api -- <jamrex.dump> [--images <uploads.tar.gz>] [--dry-run]`
  (set PG_RESTORE to pg_restore.exe if it is not on PATH; on this PC `C:/Program Files/PostgreSQL/18/bin/pg_restore.exe`).
  Reads the dump file only (`../jamrex_akkar/deploy-bundle/jamrex.dump`, dated 7 Oct); the shop DB on :5432 refused the .env login, never touched. One item per shop variant (size x scent), one Single pack, retail price; matched by sourceKey so re-runs update and add only, new price rows only when changed, namesLocked names kept, stock and cost never imported. Dev DB now has 12 shop categories + 139 items, all with 0 stock and no cost. Photos: the shop's uploads are not online (jamrex-miniyeh.com redirects to jamrexlb.com, 404), so they are served locally: `--images ../jamrex_akkar/deploy-bundle/uploads.tar.gz` copies each used photo (read in Node, no tar binary) into `MEDIA_DIR/miniyeh/...` (env `MEDIA_DIR`, default `apps/api/media`, gitignored) and sets `imageUrl` to `/api/media/miniyeh/...`. The API serves `/api/media/*` publicly, images only (webp/jpg/png), 30-day cache, 404 otherwise. 115 photos (5.5 MB) cover all 139 items; checked on `/products` and `/sell`. Production backups must include `MEDIA_DIR`.
- Photo upload (2026-11-06): item editor picks a photo (file or camera), shrinks it in the browser to 800px webp, sends raw bytes to
  `POST /api/items/photo` (items.edit; 3 MB max; kept only if the bytes really are webp/jpeg/png, random name under
  `MEDIA_DIR/items/YYYY/MM/`; audited). Checked: real photo stored, fake "image" with script refused (422).
- Till redesign (2026-11-06), `/sell`: photo tiles, one tile per product (same names + category) showing category and size/scent,
  or "N sizes / N kinds" when there are several; tapping those opens `VariantPicker` (size → scent/colour → pack with price).
  Customer name field (optional, 60 chars): names held sales (HeldSale.label), saved on the sale (`Sale.customerName`, migration
  `20261106150000_sale_customer_name`), printed on the receipt. Held count badge in the top bar. Checked end to end (hold, resume, pay,
  receipt #7 shows the name). The owner wants NO browser alert/confirm/prompt anywhere: the only one (clear sale) is now an inline confirm.
- Export everywhere (2026-11-06): `PageHeader exportRows={...}` adds an Export menu (Excel .xlsx or CSV) on every data page; reports
  use `ReportActions`. Writers are in `packages/shared/src/text/sheet.ts` (no library; tests pass; Excel opens the files, RTL in Arabic,
  numbers stay numbers, dates as `YYYY-MM-DD HH:MM`, CSV guarded against formula injection). Paged lists export ALL rows via
  `fetchAllPages` (100 per request). Open to everyone who can see the page: the `reports.export` permission is no longer checked
  (left in the catalogue; remove it or reuse it later). Not on form-only pages (account, labels, business details).
- Cartons (2026-11-06): the model already had them (Pack.qtyBase N, own retail price, SEALED vs LOOSE stock, receive by carton,
  sell a carton from sealed stock). Added: on `/products` tick several items → "زيد كرتونة" sets one carton (name, pieces, price)
  on all of them (`POST /api/items/cartons`, items.edit, price needs items.price; an existing pack of that size is updated; audited).
  Carton prices show "= X a unit" in the item editor, the add-carton sheet and the till picker. Selling singles with no loose stock
  now opens sealed cartons inside the sale (REPACK pair, refType "sale", so a void puts them back). Checked: 700 ml dish liquid ×4
  scents got a 24-piece carton at $45; received 2 cartons (receipt #3), sold 1 single (sale #8) → 24 sealed + 23 loose.
  Test receipt #3 was entered at $360/carton by mistake; corrected with a manual cost change to $1.50/unit (dev DB only).
  Not built: a separate wholesale price for supermarkets/distributors (price lists are Phase 2; `PriceList` table exists).

## Git

History was rewritten on 2026-11-06 at the owner's request: only `wouroudelkhaldi`, no co-author lines, small commits.
Everything up to the carton work is committed; the working tree is clean.
The owner's global `commit-msg` hook rejects any AI attribution in commit messages (and now runs correctly). Never bypass it.

## Next, in order

1. Test-print a label and scan it with a real scanner.
2. Add cartons to the imported items (tick + "زيد كرتونة"), then receive opening stock and enter costs (all at 0 stock, no cost).
   If distributors need a cheaper carton price than the shop, build the wholesale price list next (Phase 2 item, owner's call).
3. Margin by month report `/reports/margin` (still "soon" in the menu); can reuse `/reports/items` per month.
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
  Stopping the background `npm run dev` can leave the old `node dist/main` holding port 3101; kill it, or the new API never starts and old code keeps answering.
- `npm run build -w @pos/shared` needs Node on PATH in Git Bash (`export PATH="/c/Program Files/nodejs:$PATH"`), or it silently
  does nothing and the API answers 500 for new schemas. Restart the API after rebuilding shared; watch mode doesn't see it.
- Never use window.alert / confirm / prompt in the web app (owner's rule): confirm inline or in a sheet.
