# POS & Cash Book — Product Design (for review, no code yet)

نظام نقاط بيع ودفتر صندوق متكامل — عربي أولاً

Working name: **TBD** (the product needs a name; it is not called "Jamrex").
First customer: **Jamrex Miniyeh (Akkar branch)**.
Status: **design only**. Nothing is built. Review this, then building starts.

---

## 1. What it is

A complete, sellable point-of-sale and cash-book system for retail and wholesale stores, built **Arabic first** with full English. Each store gets **its own installation**: one or many branches, one or many tills. Jamrex Miniyeh is the first installation. The same product is later installed for other stores, each with its own data, logo, staff, roles, currencies and settings.

It is not a single page. It is a full product with a till, a back office, a manager app on the phone and a sales-rep app. On our side, as the vendor, there is a small licence and update server.

**"Simple" means easy to use, not small.** Every screen does one job clearly, but there are many screens.

## 2. Decisions already made

| Topic | Decision |
|---|---|
| Product | A POS product sold to other stores later; Jamrex is store #1 |
| Selling model | **Installed per store**: each store gets its own installation and its own database, activated by a licence |
| Roles & permissions | Fully dynamic: each store creates its own roles from a permission catalogue, with limits |
| Default language | Arabic (RTL); English is a toggle; built so more languages can be added |
| Jamrex product source | The Miniyeh shop's own database, via a `pg_dump` of the catalogue tables only |
| Project folder | `projects\jamrex_pos` |
| LBP rounding (Jamrex) | Nearest 5,000 ل.ل. (a per-currency setting) |
| Receipt paper (Jamrex) | Not known yet; the receipt designer supports 58mm and 80mm |

---

## 3. The "wow": what makes it feel like a real, premium POS

- **A designed product, not an admin template.** A custom design system (colours, type, spacing, motion) in light and dark mode, with a proper Arabic typeface and clear numerals. Each store's logo and brand colour appear on the till, receipts and invoices.
- **The till is fast and satisfying.** Keyboard-first and scanner-first, but touch-friendly for touchscreen terminals. A short sound and a flash confirm each scan (a different sound for "not found"). Lines slide in. The total is big and unmissable.
- **Customer display.** A second screen or tablet facing the customer shows the cart and the total in both currencies, with the store's logo and offers between sales.
- **Command palette** (Ctrl+K / ⌘K) in Arabic and English: type «مرتجع», «سعر الدولار» or an item name and jump straight there.
- **Live dashboard.** Sales, cash and alerts update as they happen, with charts that read well on a phone.
- **Beautiful receipts and invoices.** A receipt designer with logo, Arabic and English, a QR code (receipt lookup / returns), and an A4 invoice with the store's letterhead.
- **Installable apps.** The manager and rep apps install to a phone's home screen (PWA), with push notifications.
- **15-minute setup for a new store.** A guided setup wizard: business info → branches → currencies and rates → taxes → import products (Excel, CSV or a connector) → staff and roles → print a test receipt → first sale. A demo mode with sample data for sales demos.
- **Works through a bad connection.** The till keeps its cart and finishes sales through short drops; the rep app works fully offline and syncs later.
- **Trust built in.** Every action is logged with who, when and which device; nothing about money or stock can be edited or deleted, only reversed.

---

## 4. Modules and pages

The back office has a sidebar with these modules. A store can switch modules on or off (e.g. a store without reps never sees Field sales).

### 4.1 Sell — البيع (till)
Sell screen · payment (multi-currency, split, change suggester, quick-cash buttons) · held sales «تعليق» · price check «فحص سعر» · returns «مرتجع» · voids «إلغاء» (with manager PIN) · reprint «نسخة» · open / close drawer · expense from the till · goods received at the counter · customer display · offline-safe cart

### 4.2 Sales — المبيعات
All sales and receipts with search and filters · sale detail with every payment, return and void · invoices (A4 / PDF, share on WhatsApp) · quotes «عرض سعر» [2] · sales by cashier, drawer and device

### 4.3 Products — الأصناف
Items with variants (any attributes: size, colour, scent…) · packs and units (piece, carton, kg…) · multiple barcodes per pack · **barcode label printing** «طباعة ملصقات» · categories and brands · price lists with rules and exceptions · bundles / offers with components · scheduled price changes · promotions (buy X get Y, % off a category, time-limited) · images · bulk edit · import / export (Excel, CSV, connectors) · price-change history

### 4.4 Inventory — المخزون
Stock by branch, location and form (sealed carton / loose) · goods received «استلام بضاعة» · transfers between locations and branches · stocktakes «جرد» (full or partial, scanned with a phone) · adjustments with reasons (damaged «تالف», expired, count) · opening a carton · low-stock and reorder suggestions · stock value at cost · slow movers and dead stock · full movement history per item

### 4.5 Purchasing — المشتريات [2]
Suppliers «الموردين» · purchase orders · goods received against an order · supplier invoices and payments · supplier balances and statements · landed cost into item cost

### 4.6 Customers — الزبائن [2]
Customer records · price list per customer · credit limit · balances «الديون» · customer statement «كشف حساب» · debt payments «دفعة على الحساب» · ageing (30/60/90 days) · reminders on WhatsApp · loyalty points [later]

### 4.7 Cash — الصندوق
Drawers and shifts · the safe «الخزنة» · head-office transfers · expenses «مصاريف» with photo and approval · other income · staff advances «السلف» · currencies and exchange rates · blind close by banknote type · day report (Z-report) · cash position per currency, live

### 4.8 Field sales — المبيعات الميدانية [3]
Rep app (offline) · van stock · orders «طلبيات» · deliveries «تسليم» with short numbers · collections · rep settlement (goods and cash) · cashier confirmation queue

### 4.9 Reports — التقارير
Sales (by hour, day, item, category, cashier, branch, price list) · gross margin · cash flow «حركة النقد» (never called profit) · expenses by category · drawer differences · tax report · stock value, low stock, slow movers · receivables ageing · supplier balances · **control reports** (voids, discounts, returns, price overrides, rate changes, stock adjustments by employee, expenses without photo) · compare periods · every report exports to Excel and PDF · saved and scheduled reports by email / Telegram

### 4.10 Dashboard & alerts — لوحة التحكم
Today at a glance on the phone · alerts (drawer short/over, void spikes, rate not confirmed, out-of-stock on the floor, expenses waiting, credit limits passed, backup failed) · daily summary message

### 4.11 Staff & access — الموظفين والصلاحيات
Employees · **roles and permissions** (section 5) · branch assignment · devices (registered tills) · PINs and passwords, two-factor · login history · active sessions (sign out remotely) · employee activity

### 4.12 Settings — الإعدادات
Business profile and branding · branches · locations · currencies, rates and rounding · taxes · receipt and invoice designer · numbering formats · expense categories · reasons lists (return, adjustment, discount) · languages · modules on/off · hardware (printers, drawer, display, scale) · backups and data export

### 4.13 Audit — سجل الحركات
Every action by every person, filterable, read-only, exportable

### 4.14 System — النظام (inside each installation)
Licence status and plan · version and updates («تحديث النظام») · backups (schedule, last success, restore) · support access (time-limited, logged, switched on by the owner) · system health

### 4.15 Vendor licence & update server (ours, separate small app) [4]
Customers and their installations · issue / renew / revoke licences · plans and modules per licence · release channel and update packages · which version each installation runs (only if it reports in) · support notes

---

## 5. Roles and permissions (fully dynamic)

### How it works
1. **Permissions are a fixed catalogue in the code** (the list below). A new feature adds new permission keys.
2. **Roles are data, created by each store.** A store admin builds any role («كاشير مسائي», «محاسب خارجي»…) by ticking permissions on a matrix screen. Roles can be copied, renamed and deactivated.
3. **Starter templates** come with every new store and can be edited: Owner «مالك», Manager «مدير», Accountant «محاسب», Supervisor «مشرف», Cashier «كاشير», Stock keeper «أمين مستودع», Sales rep «موزّع».
4. **Limits, not just yes/no.** Many permissions carry a limit: maximum discount %, maximum void or return amount, maximum expense without approval, maximum credit sale, price override up to X%. Above the limit, the till asks for a PIN from someone whose limit is higher, and records both names.
5. **Scope.** A permission can be limited to *own shift*, *own branch* or *all branches* (e.g. a cashier sees only their own sales; an area manager sees all branches).
6. **Per employee:** one or more roles, per branch, plus individual extra grants or removals when needed.
7. **Enforced in three places:** the screen hides what you can't do, the server refuses it, and the database itself enforces store isolation. Every role change is in the audit log with before/after.
8. **The Owner role cannot lock itself out**, and there is always at least one owner.

### The permission catalogue (grouped by module)

| Module | Permissions (key — Arabic label) |
|---|---|
| Sell | `sell` بيع · `sell.discount` حسم *(limit %)* · `sell.price_override` تعديل سعر *(limit %)* · `sell.void` إلغاء بيعة *(limit amount)* · `sell.return` مرتجع *(limit amount)* · `sell.return_no_receipt` مرتجع بدون وصل · `sell.credit` بيع بالدين *(limit)* · `sell.wholesale_price` سعر جملة · `sell.hold` تعليق · `sell.reprint` إعادة طباعة |
| Cash | `drawer.open` فتح صندوق · `drawer.close` تسكير صندوق · `drawer.see_expected` رؤية المفروض قبل العدّ · `cash.expense` تسجيل مصروف *(limit)* · `cash.expense_approve` موافقة مصاريف · `cash.transfer` تحويل للخزنة · `cash.safe` إدارة الخزنة · `cash.head_office` تحويل للإدارة · `cash.advance` سلفة · `rate.set` سعر الصرف |
| Products | `items.view` · `items.edit` تعديل أصناف · `items.price` تعديل أسعار · `items.cost_view` رؤية الكلفة · `items.cost_edit` · `items.import` استيراد · `labels.print` طباعة ملصقات · `pricelists.manage` · `promotions.manage` |
| Inventory | `stock.view` · `stock.receive` استلام بضاعة · `stock.transfer` نقل · `stock.adjust` تصحيح *(limit qty/value)* · `stock.count` جرد · `stock.count_approve` اعتماد جرد |
| Purchasing | `suppliers.manage` · `po.create` · `po.approve` · `supplier.pay` |
| Customers | `customers.view` · `customers.edit` · `customers.credit_limit` · `debt.collect` قبض دين · `debt.write_off` شطب دين |
| Field | `rep.app` · `rep.deliver` · `rep.collect` · `rep.settle` تسوية الموزّع |
| Reports | `reports.sales` · `reports.margin` الربح الإجمالي · `reports.cash` · `reports.stock` · `reports.control` تقارير الرقابة · `reports.export` |
| Admin | `staff.manage` · `roles.manage` الصلاحيات · `devices.manage` · `branches.manage` · `settings.manage` · `audit.view` · `period.lock` إقفال الشهر · `data.export` |

---

## 6. Built to be sold: one installation per store

### What a store gets
- **Its own installation and its own database.** No store's data ever sits next to another's. One installation = one business, with **branches → locations → tills** inside it, and reports per branch or combined.
- **Two ways to install, same package:**
  - **On a small cloud server for the store** (Jamrex: Frankfurt). Best when the owner checks from a phone, there are several branches, or there is a rep in the field.
  - **On a mini-PC in the shop**, on the shop's own network. The till keeps working with **no internet at all**; only remote access and backups need it. For remote access from the owner's phone we set up a secure tunnel; no ports are opened on the shop's router.
- **Installed in one step.** The product ships as a versioned Docker bundle (app + Postgres + Caddy) with a setup script; on Windows mini-PCs, a one-click installer around the same bundle. After it starts, the setup wizard takes over (section 3).

### Licence
- Each installation is activated with a **signed licence file**: store name, plan, enabled modules, limits (branches, tills, users), and expiry.
- The licence is checked **offline**, using a signature only we can create. No internet is needed to keep selling.
- When a licence expires there is a **grace period**, then the system goes read-only (reports and export still work). **It never blocks access to the store's own data.**
- Plans: e.g. Basic (retail till) / Pro (+ inventory, purchasing, multi-branch) / Wholesale (+ customers, debts, price lists, field sales). Modules outside the plan are hidden, not deleted.

### Updates
- Numbered releases with release notes in Arabic and English.
- «تحديث النظام» in the System page: **automatic backup first**, then download the update, apply database changes, restart. If anything fails, it rolls back to the backup.
- Database changes are always additive and backwards-safe, so any old installation can update straight to the newest version.
- Updates can also be installed from a USB file for shops without good internet.

### Backups (more important than ever, since each store runs its own)
- Automatic nightly backup, plus one before every update.
- Kept on the machine **and** copied off it: cloud storage (S3-compatible) or a USB drive / second PC for offline shops.
- The owner sees the last successful backup on the dashboard; a failed backup is an alert.
- Restore from the System page, with a test-restore check.

### Support
- Support access is **off by default**. The owner switches it on for a set time; every action we take is in the audit log.
- Optional "report in" ping (version, licence, backup status, health) to our licence server, so we know who needs an update. The owner can turn it off; no sales data is ever sent.

### Nothing hard-coded
- **Nothing Lebanese:** currencies, rates, rounding, taxes, languages, receipt text and numbering are settings. "Lebanon: USD + LBP, manual rate, round to 5,000" is a **preset** in the wizard.
- **Nothing Jamrex:** the Miniyeh shop import is one **connector**; others are Excel/CSV templates, and later WooCommerce and Shopify.
- **Branding per installation:** logo, colour, receipt header and footer, invoice letterhead.
- **The store owns its data:** full export any time (Excel + database dump).

---

## 7. Arabic first

### Rules
1. Arabic is the default. Layout is right-to-left. `EN` / `عربي` in the corner, remembered per person.
2. **Everyday shop Arabic, not formal Arabic.** We write what a cashier says out loud: «الباقي» not «المبلغ المتبقي للإرجاع»، «كرتونة» not «عبوة كرتونية».
3. Arabic text is written first; English follows. Each store can override any label (a store may say «زبون» or «عميل»).
4. Western digits (0-9) by default, as Lebanese receipts use; Arabic-Indic digits are a setting.
5. Search ignores alef forms (أ/إ/آ/ا), ة/ه, ى/ي and tashkeel, so «منظف ارضيات» finds «منظّف أرضيات».
6. Mixed Arabic / English / numbers render correctly (bidi-safe) on screens, receipts and PDFs.

### Wording list
**Please check this with real cashiers.** It matters more than the code.

| English (internal) | Arabic on screen | Note |
|---|---|---|
| Till / cash drawer | الصندوق | |
| Safe | الخزنة | |
| Head office | الإدارة | |
| Sale | بيعة / المبيعات | |
| Receipt | وصل | |
| Invoice | فاتورة | |
| Quote | عرض سعر | |
| Pay | ادفع | |
| Total | المجموع | |
| Received | قبضت | |
| Change (to customer) | الباقي للزبون | |
| Still owed | الباقي على الزبون | |
| Exchange rate | سعر الدولار / سعر الصرف | |
| Retail / Wholesale | مفرّق / جملة | |
| Single unit / Carton | حبّة / كرتونة | «3 كراتين و11 حبّة» |
| Stock | البضاعة / المخزون | |
| Back room / Shop floor | المستودع / المحل | |
| Rep / Rep's car | الموزّع / سيارة الموزّع | |
| Stocktake | جرد | |
| Stock adjustment | تصحيح بضاعة | |
| Open a carton | فتح كرتونة | |
| Goods received | استلام بضاعة | |
| Payment for goods | دفعة بضاعة | Not an expense |
| Supplier | مورّد | |
| Expense | مصروف | |
| Other income | دخل آخر | |
| Hand takings to manager | تسليم الغلّة | A transfer |
| Staff advance | سلفة | Owed back |
| Opening float | فراطة أول الدوام | |
| Shift | دوام | |
| Close the drawer | سكّر الصندوق | |
| Counted / Expected | المعدود / المفروض | |
| Short / Over | ناقص / زايد | |
| Banknote types | فئات | |
| Void | إلغاء بيعة | |
| Return | مرتجع | |
| Damaged | تالف | |
| Discount | حسم | |
| Hold sale | تعليق | |
| Price check | فحص سعر | |
| Reprint | إعادة طباعة | Printed «نسخة» |
| Customer | زبون | |
| Debt / balance | دين / عليه | «عليه $200» |
| Debt payment | دفعة على الحساب | Not a sale |
| Customer statement | كشف حساب | |
| Price list | لائحة أسعار | |
| Order / Delivery (rep) | طلبية / تسليم | |
| Approve / Reject / Pending | موافق / مرفوض / بانتظار المراجعة | |
| Opening balances | أرصدة أول المدة | |
| End-of-day report | تقرير آخر النهار | |
| Month lock | إقفال الشهر | |
| Gross margin | الربح الإجمالي | Not net profit |
| Cash flow | حركة النقد | Never «ربح» |
| Roles / Permissions | الأدوار / الصلاحيات | |
| Labels | ملصقات | |

Expense categories (editable): مازوت الموتور · كهربا · مي · نقل · صيانة · مواد تنظيف · ضيافة · سلفة موظف · غير ذلك

### Sell screen (Arabic, right to left)

```
┌───────────────────────────────────────────────────────────────────┐
│ [شعار المحل]  صندوق ١ · رنا        سعر الدولار: 89,500   EN │ ⌘K │
├──────────────────────────────────────┬────────────────────────────┤
│  [ امسح الباركود أو ابحث ▌        ]  │  الفاتورة            ١٢٤٥ │
│                                      │  منظف أرضيات 750 مل ×2 $4.50│
│  [العناية بالسيارة] [تنظيف المنزل]   │  مسحوق غسيل 4 كغ   ×1 $10.00│
│  [الغسيل] [الأقمشة] [الأحذية]        │  ──────────────────────────│
│  [العروض] [المعطّرات] [المفضّلة ★]   │  المجموع          $14.50   │
│                                      │                1,300,000 ل.ل.│
│  آخر الأصناف: ...                    │  [ زبون ] [ تعليق ] [ حسم ]│
│                                      │  [        ادفع  F12       ]│
└──────────────────────────────────────┴────────────────────────────┘
```

### Payment screen

```
  المطلوب:            $14.50   =   1,300,000 ل.ل.
  قبضت دولار:   [ 10 ]     [$20] [$50] [$100]
  قبضت ليرة:    [ 400,000 ] [100,000] [500,000] [1,000,000]
  ───────────────────────────────────────────
  الباقي على الزبون:   0
  الباقي للزبون:   $0.00  أو  15,000 ل.ل.  أو  مختلط   ← اختر
                 [ تمّ ]   [ على الحساب ]
```

---

## 8. Seen from three chairs (why the features above exist)

**Accountant: "can I trust and close the numbers?"** Goods received with cost and moving-average cost · paying a supplier is not an expense · returns separate from voids · damaged stock at cost · opening balances · gap-free numbering · stored daily Z-report · month lock · customer and supplier statements · staff advances · head-office transfers · Excel export everywhere · read-only audit trail · tax report.

**Cashier: "can I serve a queue fast without mistakes?"** Scanner-only flow · type quantity then scan · carton barcode adds a carton · forgiving Arabic search · unknown-barcode flow · hold sale · price check · reprint marked COPY · quick-cash buttons · change suggester · manager PIN at the counter · blind close by banknote type · cart survives a dropped connection · drawer opens on payment.

**Owner: "what do I need from my phone?"** Today at a glance · alerts · morning rate confirmation before the first sale · gross margin by item, category and price list · money sitting on the shelf · slow movers · this week vs last · who owes me · per-cashier control reports · daily summary message · backup status.

---

## 9. Money rules

- Each store has a **base currency** (Jamrex: USD) and any number of **cash currencies** (Jamrex: USD, LBP).
- Amounts are stored as **integers in the currency's smallest unit** (USD cents, whole LBP). No floating point anywhere money is handled.
- Rates are set by hand (or later from a source, per store). **Every change is its own record.** Every sale, payment and expense **freezes the rate it used**.
- Rounding is **per currency** (Jamrex LBP: 5,000). The rounding difference is stored on each sale.
- A sale stores: total in base currency, rate(s), received per currency, change per currency, rounding, tax.
- **Each currency is its own cash balance** in each drawer and safe. Nothing is converted to be stored.
- Debts are held in the base currency; each payment is recorded in the currency handed over at that day's rate.
- Taxes: any number of tax rates (Jamrex starts at 0%), stored on every line.

## 10. Data model (plain version)

**The core rule: money and stock are only ever added as new rows.** Corrections are reversing rows. Balances (cash, stock, debts) are always added up from the rows, never stored. The database refuses UPDATE and DELETE on these tables.

**One database = one business**, so there is no store id on every row. Records carry `branch_id` wherever a branch matters.

**Setup and access:** `business` (one row: name, branding, base currency) · `licence` · `branch` · `location` · `device` · `employee` · `role` · `role_permission` (with limit and scope) · `employee_role` (per branch) · `employee_permission_override` · `setting` · `currency` · `tax_rate` · `numbering_sequence` · `receipt_template`

**Catalogue:** `category` · `brand` · `attribute` + `attribute_value` (size, colour, scent…) · `product` · `item` (one sellable variant) · `unit` (piece, carton, kg) · `pack` (item × unit × quantity in base units) · `barcode` (→ pack) · `bundle_part` · `price_list` · `price_rule` · `promotion` · `item_source` (link to an external catalogue, e.g. the Miniyeh shop's variant id)

**People:** `customer` · `supplier`

**Add-only records:** `price_change` · `cost_change` · `rate_change` · `shift` + `drawer_count` · `sale` + `sale_line` (price **and cost** frozen) + `sale_payment` · `return` + lines · `cash_move` · `stock_move` (item, location, form, quantity in base units, unit cost) · `debt_move` (customer) · `supplier_move` · `goods_receipt` + lines · `purchase_order` + lines · `expense` + `expense_review` · `stock_count` + lines · `day_report` · `period_lock` · `audit_event`

**Phase 3:** `rep_order` · `delivery` · `rep_settlement`

**Not money records:** `held_sale` (parked carts)

## 11. Importing products

- **Excel / CSV template** for any store, with a preview before anything changes.
- **Connector: Miniyeh shop (Jamrex).** On the shop server, dump only the catalogue tables (categories, products, sizes, scents, variants, images); customers, orders and staff never leave the shop. Upload the file in «استيراد الأصناف».
- **Every import shows a preview first:** new items, changed prices, changed names, items gone. Nothing changes until a manager presses «اعتمد».
- **On confirm:** new → added; name, category or picture changed → updated; price changed → a new `price_change` row; gone from source → switched off, never deleted.
- **Never overwritten:** barcodes, cost, packs, low-stock levels, bundle contents, stock, and any name corrected in the POS.
- Prices are converted to integer cents by exact text conversion.
- Later connectors: WooCommerce, Shopify.

## 12. Hardware

| Device | How |
|---|---|
| Barcode scanner (USB) | Acts as a keyboard; the scan box keeps focus |
| Phone camera | Scans in the manager and rep apps (stocktake, deliveries) |
| Receipt printer | A small helper app on the till PC prints over USB or network (ESC/POS). Receipts are **drawn as an image** so Arabic prints correctly on any printer, 58mm or 80mm. Browser print as fallback |
| Cash drawer | Opened by the receipt printer on payment |
| Customer display | A second screen or a tablet opening a pairing link |
| Label printer | Barcode / shelf labels from the products screen |
| Scale [later] | Weighed items and scale barcodes for grocery stores |

## 13. Stack, hosting, security

- **NestJS API + React (Vite) web app + a shared package**, in one repository (npm workspaces). One versioned API serves every client: till, manager phone, rep app, customer display, print helper, connectors. The shared package holds the permission catalogue, validation schemas and API types, so client and server can't drift. **PostgreSQL + Prisma.** Tailwind with logical (RTL-safe) properties and a custom component library.
- Database triggers block UPDATE/DELETE/TRUNCATE on money, stock and audit records, and the API connects as a separate least-privileged database role that owns nothing and has no UPDATE/DELETE rights on those tables.
- **Packaging:** one versioned Docker bundle (app + Postgres + Caddy) per installation, plus a Windows installer wrapper for in-shop mini-PCs. Runs fully without internet; external services (Telegram, email, off-site backup) are optional.
- **Jamrex installation:** a small always-on cloud server in Frankfurt (owner on the phone, rep in the field). Not Vercel Hobby, not serverless.
- **Backups:** built into the product (section 6).
- **Security:** no public sign-up for staff (each store's owner invites them) · passwords + two-factor for remote access · PIN switching only on registered tills · login lockout · session list with remote sign-out · `noindex` on the app.

---

## 14. Roadmap

| Phase | Ships | Result |
|---|---|---|
| **0. Foundation** | Business & branches, auth, **roles & permissions**, Arabic/English, design system, settings, audit, setup wizard skeleton, install bundle, built-in backups | The skeleton every module sits on |
| **1. Retail till** | Products & import, barcodes & packs, labels, rates, sell, pay, hold, returns, voids, drawers & shifts, blind close, expenses, goods received, stock & stocktake, Z-report, dashboard, alerts, core & control reports, receipt printing, customer display | **Jamrex goes live at the counter** |
| **2. Wholesale & back office** | Customers, price lists, credit and debts, statements, invoices & quotes, suppliers, purchase orders, promotions, month lock | Jamrex wholesale; product is useful to most shops |
| **3. Field sales** | Rep app (offline), van stock, orders, deliveries, collections, rep settlement | Jamrex's rep fully covered |
| **4. Productise** | Licences & plans, vendor licence/update server, one-click updates with rollback, Windows installer, offline update by USB, WooCommerce/Shopify connectors, demo mode, marketing site | Ready to install for other stores |

**Go live early:** within phase 1 the till goes into real use at Jamrex as soon as sell, pay, close and print work, so the rest is shaped by real use.

## 15. Still to answer

- **Product name** (and a domain for it)
- Jamrex: printer model and paper width · VAT · receipt address and phone · for each of the 20 offers, pre-packed or assembled at the counter · where cost prices come from · units per carton · how many price lists
- **Pricing:** one-time licence, yearly licence, or one-time + yearly updates/support?
- **Who hosts a store's cloud server:** the store's own account, or us on their behalf (managed install)?
- **The Arabic wording list:** check it with real cashiers
