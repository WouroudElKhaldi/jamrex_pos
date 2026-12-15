# Handoff: where the POS stands and what's next

Read this first if you are picking the work up in a new session. Kept up to date at the end of every working session.
Last updated: 2026-12-15 (checkout: retries when two tills meet, the same checkout sent twice is one sale, database tests, CI), branch `main`.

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
  The owner's one exception: the phone app under `/app` has bottom tabs instead, because it must look like an app.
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
- Wholesale prices (2026-11-06): price list `wholesale` (migration `20261106170000_wholesale_price_list`). Every pack can have a
  wholesale price next to its retail one (item editor, and the add-carton sheet for many items at once; items.price). A pack with
  no wholesale price sells at its retail price on wholesale. Till: a "مفرّق | جملة" switch above the customer name, only for
  `sell.wholesale_price` (moved to phase 1; grant it to the distributor's role); it stays set between sales, shows an amber
  "selling at wholesale" line, re-prices the cart, and is kept with held carts. The server re-prices from the list and refuses
  wholesale without the permission. Sale.priceListId is saved; the receipt prints "بيع جملة"; sales list has a badge and an
  export column. Checked: 700 ml dish liquid carton retail $45 / wholesale $40, sale #9 at $40 from sealed stock.
  Not built: the price lists page (`/price-lists`, still "soon"), the list's "retail minus X%" rule (`PriceList.discountBp`
  is ignored), per-customer lists. Not tried as a cashier without the permission (the switch should not show).

- Live van tracking (2026-11-06): vans (`/vans`, vans.manage: add, rename, deactivate; trip history with "show path"),
  the distributor's page `/trip` (vans.track_self; opened on the phone), the owner's live map `/vans/map` (vans.view_map) and
  a trip's path `/vans/trips/:id`. Leaflet on OpenStreetMap tiles (free, no key, attribution shown). Tables `Van`, `VanTrip`,
  `VanPosition`, `TrackingConsent` (migration `20261106190000_vans`; it also gives the new keys to existing manager and
  sales-rep starter roles). Flow: the distributor agrees on screen once (consent text v1, `TRACKING_CONSENT_VERSION` in
  `packages/shared/src/schemas/vans.ts`; bump it to ask again), starts a trip (van + optional destination, one open trip per van
  and per driver), and while the trip is open and the page is on screen the phone's `watchPosition` fix goes out once a second
  over the WebSocket `/api/vans/socket?as=driver|map&branch=…` (`apps/api/src/modules/vans/tracking.gateway.ts`, `ws` adapter on
  the API port; session cookie + Origin check + branch + permission, re-checked every minute; 5 msgs/s cap; a driver can only
  send for their own open trip). The page holds a screen wake lock and shows a green "location sharing is on" banner; ending the
  trip (or leaving the page) stops the GPS watch. Every fix is broadcast to map viewers of that branch at once; a fix is SAVED only
  if the van moved 25 m or 60 s passed (never more than one per 2 s; fixes vaguer than 150 m are not saved). The manager can end
  anyone's trip from the map. Audit: van.create, van.update, tracking.consent, trip.start, trip.destination, trip.end.
  Retention: `VanPosition` is append-only, and its trigger allows a DELETE only once a row's `savedAt` is over 90 days old; the
  API purges those every 6 hours. Checked in the browser with a faked phone GPS (Miniyeh → Bebnine): map marker moves live,
  "N s ago" ticks, start/end from the UI, manager end from the map, path page, Arabic and English, socket refusals (no/evil
  Origin 4403, no/fake session 4401), DB refuses UPDATE/young DELETE. NOT tried on a real phone yet (needs https: geolocation
  only works in a secure context, so plain-http LAN installs can't track). Caddy now sends `geolocation=(self)`.
  Decisions taken without the owner (easy to change in `vans.service.ts`): tracking only during trips, the storage rule above,
  OSM tiles from tile.openstreetmap.org (fine for a few viewers; heavy use needs another tile host per OSM's policy).

- **Installable app (PWA).** `public/manifest.webmanifest`, hand-written `public/sw.js` (never touches `/api` or other origins; only
  the shell opens offline), `src/lib/pwa.ts` (register, install offer, iPhone hint, push on/off/test). Chrome reports it installable
  with no errors. `start_url` is `/`, and `Landing` decides: phones, and the installed app under 1024px, go to `/app`; a till PC keeps
  the full system. "Full system" in More sets `pos.fullSystem`; the phone icon in the top bar clears it.
- **Push.** `modules/push`: VAPID keys in `Setting` `push.vapid`, endpoint allow-list against SSRF, sign-out drops the device. Alerts: void,
  drawer difference, credit refused, debt collected, trip start/end, van loaded. **Real delivery is NOT verified**: headless Chrome
  can't reach the push service, so the browser never finished subscribing. Needs a real phone over https.
- **Phone app** (`features/mobile`, routes `/app/*`): Home (drawer, my day, shop day, shortcuts), Sell, Customers, Trip or Map, More,
  History. Tabs and blocks follow permissions. "My sales today" is net of returns so it compares with the day report.
- **Customers and debts** (`features/customers`, `modules/customers`): statement, open debts, collection in any currency into the
  person's own drawer, earlier debt, write-off, receivables by age at `/reports/receivables`. Append-only `DebtMove`/`DebtPayment`;
  debts are derived oldest-first from the ledger, there are no allocation rows. Credit at checkout: pick a customer, "rest on account".
- **Vans sell.** A VAN location can belong to one rep (`Location.employeeId`, set in Settings → Locations). That rep's sales, stock view
  and refusals use the van; a van can't go negative. A return lands where the person taking it is (`salesLocation` of the actor), so
  a return taken at the shop goes to the shop floor. A void puts stock back where it left. Reps have no `sell.return` by default.
- **Till redesign.** Category rail from 1280px (chips below), shared `ProductTile` (same shape everywhere, in-cart count, stock from
  `/sales/my-stock`), tighter cart, full-width Pay. Scanner and keyboard logic unchanged. `/sell` on a phone redirects to `/app/sell`.
- **Receipt.** Pure black for thermal printers. Printed from a copy directly under `<body>` (`.receipt-print`), because anything in the
  sheet is cut at its edge. `@page` can't follow content (`size: 80mm auto` is invalid and fell back to A4), so `printAtLength`
  measures the receipt and sets the exact page for that print. PDF check: one page, 80 mm wide. Not tried on a real thermal printer.

- **Rep returns switch.** Settings → business: `sales.rules` (`repReturns`, `repReturnLimit`). When on, `rep.app` holders get `sell.return` (own sales, limited). Off by default.
- **Catalogue details.** Sub-categories, brands, units, attributes: pages, item editor fields, API (`lookups.service.ts`).
- **Margin by month** `/reports/margin`, from `s.total`/`r.total` less line costs; warns when sold lines have no cost.
- **Document settings** (`modules/settings`, `Setting` table): `/settings/receipt`, `/settings/taxes`, `/settings/prefixes`. Tax decision: tax is inside the price, it never changes a total; each sale stores `taxBp` (that column existed from the first sales migration) and the receipt shows the tax inside the total. Prefixes change display only, numbers stay gap-free. Only sale and return numbers use prefixes so far.
- **Appearance** `/settings/appearance`: per person (`Employee.appearance`), cached in `pos.appearance`; theme, text size, narrow menu, and a colour scheme (`palette`: the shop's colour, nine presets, or `custom` + `customColor`). `app/theme.ts` sets `--brand`, `--brand-ink` and `--tint`; `styles.css` mixes `--tint` lightly into canvas, surfaces and lines (presets have a brighter dark-mode accent). `session.tsx` only passes the business colour to `setShopColor()`. Dark mode is neutral black (#050505 canvas), not navy.
- **Shop logo.** `POST /business/logo` (raw png/webp/jpeg, sniffed, ≤3 MB, shrunk to 512px png in the browser) and `DELETE /business/logo`, `settings.manage`; stored under `MEDIA_DIR/logo/`, URL in `Business.logoPath`, `BusinessDto.logo`. Shown in the menu, the A4 header (instead of the letter) and the till receipt (greyscale). Upload in Settings → business.
- **Menu groups** slide open and closed (grid rows 0fr → 1fr; the section is a block, not a flex column, or the trick fails).
- **Status pages** (`ui/MessagePage.tsx`, `app/StatusPages.tsx`): printed on a till receipt sliding out of a printer slot (code, title, time, ref, barcode): 404, no access, no internet, server down, crash, plus a slim offline bar. Wrong addresses no longer show the dashboard. A failed background refresh no longer takes the screen from someone mid-sale.
- **Small edits.** Stock list shows the product photo; the menu lights only the closest match; hand cursor on everything clickable (`styles.css`); pages use the full width with small margins.
- **Lists** (`ui/table.tsx`): `useServerList` (server filters and pages, `page`/`limit`, returns `total`), `useClientList` (browser), `FilterBar`, `DataTable` (table, or cards when the container is under 48rem), `Pager` (page numbers, 10/25/50/100 remembered in `pos.pageSize`). `/sales`, `/sales/returns`, `/stock/movements` now always return a page object, no more 200-row cap. Cursor paging still works for the till.
- **Returns.** A sale's sheet lists what came back per return (items, condition, reason, who) and جزئي/كامل; the Returns page has the same marker, a "what came back" column and filters. `fullyReturnedSales()` in `returns.service.ts`.

## Git

History was rewritten on 2026-11-06 at the owner's request: only `wouroudelkhaldi`, no co-author lines, small commits.
Nothing has been pushed.
The owner's global `commit-msg` hook rejects any AI attribution in commit messages (and now runs correctly). Never bypass it.

## Next, in order

The list conversion is tested: API and real Chrome (paging, per-page, filters, sale #18's sheet), no overflow on the converted pages at 360/768/1024/1920 in Arabic. English, filter clicks in the browser and card views by eye are not checked yet.

Owner's open requests, in this order:

Done: **every list is on `FilterBar` + pages + per-page.** Goods received and stocktakes now page on the server (`receiptsQuery`/`countsQuery`, `{items,total}`); shifts, expenses, income and transfers are client lists showing `t.table.capped` when the server cap (50/500/500/1000) is hit; the rest (staff, roles, vans, trips, locations, branches, currencies, lookups, attributes, categories, sub-categories, receivables, customer statement, accounts, finance categories) filter and page in the browser. Cash statement, sales by item and stock history page on screen but print every filtered row. `MarginPage` (12 rows), `DayReportPage` (one-day summary) and `BestSellersPage` (top N) are left unpaged on purpose. Checked in the browser: goods received, stocktakes, staff.

Done since: **suppliers, quotations, invoices.**
- `/suppliers` (+ `/suppliers/:id`): `Supplier` and append-only `SupplierMove` (OPENING, PURCHASE, PAYMENT, RETURN, ADJUST; + we owe more). Paying a supplier is a goods payment (`POST /cash/expenses` with `supplierId`): same place rules, money report and reviews as other payments, plus `supplier.pay`'s amount limit, and a PAYMENT move at that day's rate. Earlier balance (once, empty account) and signed corrections with a reason. `GET /suppliers/payables` exists, no page yet. `RequireAnyPermission` is new: routes open to either `suppliers.manage` or `supplier.pay`. `GoodsReceipt.supplierId` exists but nothing sets it yet.
- `/quotations` (+ `/quotations/:id`): the till's **Quote** button prices the cart on the server (same rules as a sale: wholesale right, discount limit), freezes it, valid N days to the end of the Beirut day. A4 print, cancel, **Open in the till** (`/sell?quote=id`: today's prices, warns when the total changed); the sale sends `quoteId` and marks it ACCEPTED in the same transaction. EXPIRED is derived (open and past its date). `QuoteLine` append-only.
- `/invoices` (+ `/invoices/:id`): **Issue invoice** on a sale's sheet (not voided ones); one per sale (asking again returns it), customer details from the customer on file or typed. Append-only. A4 with tax included and before tax. Shared A4 layout: `features/documents/A4Document.tsx` (`.print-area`): fixed colours (teal accent, white paper in dark mode too, `print-color-adjust: exact`), customer and detail blocks, total band, other-currency totals at the sale's rates, notes, signature lines, footer at the page foot, CANCELLED/EXPIRED/VOIDED stamp; on phones the table scrolls inside the paper. Not test-printed on real paper yet.
- Not checked in the browser: paying a sale that came from a quote (Owner had no open shift) — the quote should turn ACCEPTED.

- `/purchases`: a purchase is a goods receipt with `supplierId` (`POST /stock/receipts` with `supplierId`); it posts PURCHASE = Σ packs × pack cost, to the cent, so the supplier's balance goes up and is paid from the supplier's page. The list is `/stock/receipts?supplied=yes` (filters: supplier, date, their invoice no., item). **Buy goods** on the purchases page and on a supplier's page; the receive sheet has an optional supplier and a running total. `GET /stock/receipts` is open to `stock.view`, `suppliers.manage` or `supplier.pay`. Fixed: goods received showed the pack size as units and costed one pack; `GoodsReceiptDto.total` is now the receipt's real total.

- `/purchase-returns`: goods from one purchase go back to its supplier (`POST /purchase-returns`, new permission `supplier.return`). Started from a purchase's detail sheet (**Return to supplier**), whole packs, at most what is left per line; stock leaves the line's location as `SUPPLIER_RETURN` at the cost paid (refused if that place no longer holds it), and a RETURN move takes the total off the supplier's balance. Reasons: damaged, expired, wrong, extra, other; optional credit note no. `PurchaseReturn`/`PurchaseReturnLine` append-only; numbers use the `purchaseReturn` prefix (PR-). Receipts now carry `returnedPacks` per line and `returned`; `GET /stock/receipts/:id` is new. **Not yet checked in the browser** (the pane lost its sign-in after the restart): return 1 carton from receipt #4 → supplier balance should drop by $30 (it is $468 now, after PO-1).
- `/purchase-orders` (طلبات الشراء): `PurchaseOrder`/`PurchaseOrderLine` (migration `20261110110000_purchase_orders`; lines editable while DRAFT). Flow: draft (po.create, editable) → approve (po.approve, checked against its amount limit) → receive goods against it (ReceiveSheet with `order`: supplier locked, what is still to come prefilled at the agreed pack cost and discount; the receipt stores `purchaseOrderId`, adds stock and what we owe as any purchase) → state is worked out from what arrived per pack: approved / partial / received; or close (stop waiting) or cancel (only before anything arrived). Numbers PO-. Detail page prints as an A4 order and shows received vs ordered per line and the deliveries. Supplier page has an **Order** button (`/purchase-orders?new=1&supplier=…`). po.create and po.approve are now phase 1. **Checked in the browser:** test order PO-1 to "TEST مورّد الشمال" (10 × dashboard cleaner at $2.50 −10%, 6 × fabric cleaner 1 L at $4 = $46.50) drafted, approved, part received as P-5 ($33.00, supplier now owed $468), second receive prefilled only the 6 left, then closed.
- Expense review: nobody reviews their own expense **except the owner** (their own expenses show موافق / سؤال / رفض too). Expense #7 (Omar Delivery, $200) approved this way in the browser.
- `/price-lists` (+ `/price-lists/:id`, `pricelists.manage`, now phase 1): retail (each item's own price), wholesale and lists the shop adds. A pack's price on a list = its own price there, else retail less the list's `discountBp` (`listPrice()` in shared; server `CatalogueRepo.listPrices()` prices sales and quotes; till `priceOf()` uses `/price-lists/rules`). The list page shows every pack with cost, retail, list price (type to set an own price, arrow to go back to the rule) and margin. `priceList` on sales/quotes/held carts is now any list id. Customers have an optional `priceListId` (migration `20261110120000_price_lists`); at payment, picking such a customer offers "Use them". Using any list but retail still needs `sell.wholesale_price`. **Checked in the browser:** test list "TEST سوبرماركت" (10% off) made, own price $15 on the 250 ml anti-fog pack, the till shows $15 there and $18 (rule) on the shoe cleaner. Not checked: a full sale on the list, the customer field.
- `/discounts` (`promotions.manage`, now phase 1): automatic discounts (`Discount`, migration `20261110130000_discounts`): % off on everything, a category (covers its sub-categories) or one item; optional minimum pieces per line (packs × pack size), first/last day (shop time), retail-only or every list, on/off. `bestDiscount()` (shared) picks the biggest running one per line, on the till (`GET /discounts/running`, with category parents) and on the server for sales and quotes; the line gets max(cashier's own, automatic) and `SaleLine.discountId`. The cashier's `sell.discount` limit is checked only on what they add on top (`manualDiscountBp`). The page shows status (running / scheduled / ended / off) and what each discount gave away on non-voided sales. Tests in `discounts.test.ts`. **Checked in the browser:** test discount "TEST أسبوع العروض" (10% off category العروض, retail only, running, no end) made on the page; the till took $20.00 → $18.00 on the 180 ml shoe cleaner with the discount's name on the line, nothing on wholesale; quote Q-2 saved from that cart came back $18.00 from the server. Not checked: a paid sale (Owner has no open shift), a minimum-quantity discount.
- `/coupons` (`promotions.manage`): `Coupon` (migration `20261110140000_coupons`): code (upper-case, A-Z 0-9 -, random 8-letter by default), % or amount, minimum bill, first/last day, max uses (sales not cancelled), on/off. `priceCart(lines, bp, coupon)` takes it off last and spreads it over the lines like the cart discount (`couponOff` in the result); it doesn't count against `sell.discount`. Till: **كوبون** button → code typed or scanned → `GET /coupons/check/:code`; it waits ("needs a bill of $x") until the cart reaches the minimum; the sale sends `couponCode` and the server checks it again (`coupon_*` errors) and stores `couponId`, `couponCode`, `couponOff`. Receipt shows the coupon line. **Checked in the browser:** coupon TEST10 (10%, min $15, 5 uses) made on the page; at the till $20 − $2 (discount) − $1.80 (coupon) = $16.20, a $4 cart shows "needs $15", an unknown code is refused. Not checked: a paid sale with a coupon, the van app (no coupon box there).

- **From the friend's project (diyaa-stock), built 2026-11-06:** `/reports/places` (sales by place: floor, each van; returns go against the sale's place; on account; margin; daily net bars), `/payables` (what we owe, overdue first), stock value at cost (`GET /stock/value`, `items.cost_view`) and what we owe on the dashboard, purchase pay status (`SupplierLedger.open()`: payments, returns and downward corrections settle the oldest debts first, derived, nothing stored; `GoodsReceiptDto.pay`), supplier `paymentTermsDays` (due dates, overdue) and `email`, purchase line `discountBp` (cost stored net). Left out on purpose: editing/deleting invoices, draft/approve credit notes, float money, product types (sub-categories cover it), van plate numbers.
- **Scanner.** `lib/scanner.ts`: `useScanner` catches a scan (4+ keys < 45 ms apart, then Enter/Tab) wherever the cursor is and puts back what the box held; reads keys by `e.code`, so the Arabic layout doesn't garble codes; `latinize()` fixes codes already typed in Arabic. Till: `6*code`, `6x`/`6×`, quick quantity buttons ×2…×24 and a number pad, `+`/`−` change the last line, F2 its quantity. `ItemPicker` (receive, count, labels, stock) takes scans and picks the exact pack (a carton barcode adds a carton; scanning again adds one more on receive). Camera scanning (`ui/CameraScan.tsx`, `BarcodeDetector`: Chrome on Android only).
- **Printer.** `/settings/devices` (per device, `localStorage pos.printer`): print window (with Chrome `--kiosk-printing` it prints silently), Web Serial (USB-serial and Bluetooth Classic paired in Windows as COM), WebUSB (Windows needs WinUSB via Zadig), Web Bluetooth (BLE printers). Direct printing rasterizes the receipt's printer copy (`lib/rasterize.ts`: inline computed styles → SVG foreignObject → canvas) and sends ESC/POS `GS v 0` bands, feed + cut, drawer kick on cash sales; auto print after a sale; copies; test page. **Not tested on a real printer, and nothing since the restart was checked in the browser** (the pane lost its sign-in).

1. **Done:** every menu page is built; nothing in the menu says "soon" any more.
2. **Done: screen sizes.** All 72 routes swept at 360, 768, 1024 and 1920, Arabic and English: no sideways overflow. Fixed: page grids that grew past a phone (`grid-cols-1`, `minmax(0,1fr)`), the till's four buttons now in two rows, the hourly chart on the day report (labels every 3 hours on phones). Not checked: sheets and dialogs opened one by one, and real phones.
3. **Design polish, first pass done.** Motion classes in `styles.css`: `page-in` (main is keyed by pathname, so each page change fades up), `sheet-in` (slides from its own side, mirrored in Arabic via `--sheet-from`), `pop-in` (menus, dialogs, alerts, empty-state icon), `toast-in`, `fade-in` (backdrops), `stagger` (table rows and cards come in one after another, first dozen only). Buttons press in (`active:scale-[0.97]`), clickable cards get a brand border on hover. Reduced motion turns all of it off (durations and delays). Only entrances move; sheets close at once. **Second pass done** (`lib/motion.tsx`): `ghostOnRemove` ref on Sheet and VariantPicker leaves a copy behind when React removes the overlay and plays `fade-out`/`sheet-out`/`pop-out` on its `data-exit` parts, so every way of closing animates (StrictMode re-attach is ignored). `CountUp` runs dashboard numbers up from what is on screen. `DataTable` shows `TableSkeleton` (table or cards) instead of the spinner; other pages still use `Spinner`. Hourly bars on the dashboard grow up one after another.

Then, on real devices:

4. On real phones over https: install the app, turn notifications on, send a test, one van sale end to end. Push delivery is unverified. Print one receipt on the shop's thermal printer (ask for the model; Bluetooth Classic can't work from a website).
5. Van tracking on a real phone: GPS accuracy, battery, screen stays on; ask whether 25 m / 60 s and trips-only tracking suit them.
6. Test-print a label and scan it with a real scanner.
7. Add cartons to imported items, receive opening stock, enter costs. Enter wholesale carton prices; grant `sell.wholesale_price` to the distributor's role.

**Dev data to clean up.** Hadi has an OPEN shift on `TEST van drawer` (opened USD 5000, LBP 0; sales #18 and #19, return #6: close with USD about 5645, LBP 0). Test rows: sale #19 (tax 11%, has invoice INV-1), quote Q-1 (open), quote Q-2 (discount test), discount "TEST أسبوع العروض" and coupon TEST10 (switch them off before real use), price list "TEST سوبرماركت", supplier "TEST مورّد الشمال" (expense #6: $100 from the safe; receipt #4: 2 cartons of dish liquid at $30 on account, now owed $435), brand Jamrex, unit Piece, attribute Material, sub-category Liquid. Rep returns are off, tax off, prefixes default. Never reset the dev database without asking.

When a "soon" page gets built, remove its `soon` flag in `src/app/nav.tsx` and add the route in `src/main.tsx`.

## Gotchas

- `Sale.taxBp` was in the first sales migration: check `schema.prisma` before adding a column. A failed `migrate deploy` must be cleared with `prisma migrate resolve --rolled-back <name>`.
- Validation refusals are 422, not 400.
- Filter definitions for `useServerList` go in `useMemo`. The `key` of a range filter gives `${key}Min`/`${key}Max`; a date filter sends `from`/`to`.
- Audit dates use `dayStart`/`dayAfter` in the controller: importing them in `audit.service.ts` would be a circular import.
- `/settings/documents` is open to any signed-in person on purpose (it's what they print).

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
- `nest start --watch` does not restart while any file has a TypeScript error: it keeps serving the old build (new routes 404).
- Dev DB: migration `20261106190000_vans` was applied on its own (`prisma db execute` + `migrate resolve --applied`) before
  `20261106170000_wholesale_price_list`; both are applied now. A fresh install applies them in order.
- Dev DB holds test data from this work that can't be removed (append-only): customers named `TEST زبون ...`, sales #10 to about #19, returns #4
  and #5, shift #4, a van `TEST Hadi van` assigned to Hadi and a drawer `TEST van drawer`. While that van is active, Hadi sells from it.
- A new direct dependency imported mid-session can leave Vite serving a blank page (504 Outdated Optimize Dep). List it in `optimizeDeps.include`.
- `prisma generate` can print EPERM on the engine file while the API runs; the client and types are still generated if only that file failed.
- Leftover `nest --watch` process trees may be running on this PC; close them from Task Manager if the API acts stale.
- `npm audit` lists 6 high findings, including zod (the fix is the breaking zod 4). Not addressed.
- Testing in Chrome: incognito contexts report the app as not installable and refuse push. Use a persistent profile.
- Never use window.alert / confirm / prompt in the web app (owner's rule): confirm inline or in a sheet.
