# DreamsPOS Retail POS: page-by-page review

Source: <https://dreamspos.dreamstechnologies.com/retail-pos/html/index.html> · reviewed 2026-11-06.
Every page was opened and read (247 pages; about 100 are UI-kit samples, reviewed as one group at
the end). This is a **feature reference only**: we don't copy their design or code.

How to read the tables:

- **What it has**: the page's summary cards, table columns, form fields and dialogs, as found.
- **Us**: ✅ we have it · 🟡 partly · ❌ not yet
- **Decision**: **P1** = add in Phase 1 (retail till) · **P2** = Phase 2 (wholesale & back office) ·
  **P3** = field sales · **Opt** = optional module later · **Skip** = deliberately not doing (reason given)

Their pages are templates with fake data and no logic. Where we already have a page, the note
says what *their version shows that ours should also show*.

---

## 1. Dashboards

| Page | What it has | Us | Decision |
|---|---|---|---|
| **Admin Dashboard** (`index`) | Cards: total sales, sales returns, purchases, purchase returns, profit, invoice due, expenses, payment returns, each with % vs last month. Sales & purchase chart (1D–1Y). Counts of suppliers, customers, orders. Customers overview (first-time vs returning). Top-selling products. Low-stock products. Recent sales with status. Monthly revenue vs expense chart. Recent transactions tabbed by sale / purchase / quotation / expenses / invoices. Top customers. "Product X is running low — Add Stock" banner | 🟡 our dashboard is a welcome + backups | **P1**: today's sales, returns, cash per currency, expenses, gross margin, % vs yesterday/last week; top sellers; low stock + restock alerts; recent sales; open shifts. **P2**: customers, dues |
| **Admin Dashboard 2** | Purchase due, sales due, total sales, total expenses; purchase vs sales chart; recently added products; **expired products** table | 🟡 | **P1** cards above; expiry → **Opt** (batches) |
| **Sales Dashboard** | Best sellers with sales count; recent orders with payment + status | ❌ | **P1** inside reports (best sellers) |

## 2. Super Admin (multi-company SaaS)

| Page | What it has | Us | Decision |
|---|---|---|---|
| Overview dashboard | Companies, subscribers, earnings, revenue by plan | — | **Skip**: we sell installs per store, not SaaS. Our vendor licence server (Phase 4) covers the parts we need |
| Companies | Company, email, account URL, plan, status; add company (plan, currency, language) | — | **Skip** (Phase 4 licence server has customers + licences) |
| Subscriptions | Subscriber, plan, billing cycle, payment method, expiry | — | **Skip** → our licence expiry |
| Packages | Plans with limits (customers, products, suppliers, employees, invoices…) | 🟡 | **Phase 4**: our licence carries plan, modules and limits |
| Domain | Custom domain per company | — | **Skip** |
| Purchase Transaction | Subscription payments | — | **Skip** |

## 3. Application (generic demo apps)

| Pages | What they are | Decision |
|---|---|---|
| Chat, Video Call, Audio Call, Call History, Calendar, Contacts, Email, To Do, Notes, File Manager, Projects, Social Feed, Search List | Generic admin-template apps, not POS features | **Skip**: not part of running a shop |
| Products, Orders, Customers, Cart, Checkout, Wishlist, Reviews | A mini online-shop demo | **Skip**: online selling is the Miniyeh website's job |

## 4. Layouts

| Pages | Decision |
|---|---|
| Horizontal, Detached, Two Column, Hovered, Boxed, **RTL**, Dark | We have RTL (native, Arabic-first) and dark ✅. Multiple layouts: **Skip**, one well-made layout |

## 5. Inventory

| Page | What it has | Us | Decision |
|---|---|---|---|
| **Products** | SKU, name, category, brand, price, unit, qty, created by; filters by category/brand; **Import products (CSV)**; delete | ✅ list, search, category filter | Add **qty column**, **CSV/Excel import & export** (**P1**), brand (**P2**) |
| **Create / Edit Product** | Store, warehouse, name, slug, SKU, selling type, category, sub-category, brand, unit, **barcode symbology + generate barcode**, description, single vs variable product, qty, price, tax type, tax, discount type/value, **quantity alert**, variants table (variant, value, SKU, qty, price), warranty, manufacturer, manufactured/expiry dates, images | ✅ names AR/EN, size, scent, category, image, packs with barcodes and prices, cost, low-stock level | **P1**: "generate barcode" for items without one. **P2**: brand, tax per item, sub-category, generic variants. **Opt**: expiry, warranty, manufacturer |
| Product Details | Read-only summary of one product + barcode image | 🟡 (editor only) | **P1**: item page with stock per location, price history, sales history |
| **Expired Products** | SKU, product, manufactured date, expiry date | ❌ | **Opt** (batches & expiry module; matters for food/pharmacy, rarely cleaning products) |
| **Low Stocks** | Tabs low / out of stock; warehouse, store, product, qty, **qty alert**; "send email" | ✅ alerts LOW / OUT / RESTOCK | Ours is better (restock-vs-reorder). **P1**: send the list to the owner (Telegram/WhatsApp) |
| Category | Category, slug, created, status | ✅ | — |
| **Sub Category** | Image, sub-category, parent category, code, description | ❌ | **P2** (category tree) |
| **Brands** | Brand, logo, status | ❌ | **P2** |
| **Units** | Unit, short name, number of products | 🟡 packs (single/carton) | **P2**: generic units (kg, L, box) for other stores; weighed items with the scale **Opt** |
| **Variant Attributes** | Variant (e.g. Size, Colour) + list of values | 🟡 size + scent on the item | **P2**: reusable attribute lists |
| Warranties | Name, duration, period, description | ❌ | **Opt** (electronics stores) |
| **Print Barcode** | Pick products + qty + paper size → generate + print labels | ❌ | **P1** (in our plan) |
| Print QR Code | Same with QR | ❌ | **P1** together with barcodes (QR optional) |

## 6. Stock

| Page | What it has | Us | Decision |
|---|---|---|---|
| **Manage Stock** | Warehouse, store, product, date, **responsible person**, qty; add stock | ✅ stock levels + goods received | Ours records person automatically ✅ |
| **Stock Adjustment** | Warehouse, store, product, date, person, qty; **reference number**, notes | ✅ with reasons + limits | **P1**: optional reference number; an **Adjustments list page** (history across items, filter by reason/person) |
| **Stock Transfer** | From/to warehouse, no. of products, qty, **ref number**, date; **import transfer (CSV)**; **multi-product transfer** | 🟡 one item at a time | **P1**: multi-item transfer document with a number; transfers list |

## 7. Sales

| Page | What it has | Us | Decision |
|---|---|---|---|
| Online Orders | Customer, reference, date, status, grand total, paid, due, payment status, biller | — | **Skip** (online orders) |
| **POS Orders** | Same columns for till sales; sale detail; **show payments**; **create payment** (partial payment against a sale) | 🟡 API lists sales per shift | **P1**: **Sales page** — list, search by number, filter by date/cashier/shift, detail, reprint, void, return. **P2**: payments against a sale (credit) |
| **Invoices** + Invoice Details | Invoice no, customer, due date, amount, paid, due, status; printable invoice (lines, qty, cost, discount, total) | ❌ | **P2** (A4 «فاتورة» for wholesale) |
| **Sales Return** | Product, date, customer, status, total, paid, due, payment status; add return with tax/discount/shipping | ❌ | **P1 — building next** |
| **Quotation** | Customer, date, ref, products, tax, discount, shipping, status | ❌ | **P2** («عرض سعر», convert to sale) |
| **POS 1** | Category rail, product grid with qty ±, order list, **customer info**, order details, **order tax, shipping, coupon, discount**, payment types (**cash, card, cheque, deposit, points, gift card, scan-to-pay**), **split payment**, quick cash (10–1000), **received / paying / change**, **round off**, payment receiver, **sale note, staff note**, hold (with order reference), void, **recent transactions**, **orders (on hold / unpaid / paid)**, **print receipt, gift receipt, resend email**, **cash register details**, **today's sale**, **today's profit**, calculator, barcode | ✅ grid, cart, hold, void, quick cash, change, rounding, discounts, receipt | **P1**: recent sales drawer (reprint / return / void), today's sales & profit (permission-gated), cash register summary on the till, **sale note**, gift receipt, logged no-sale drawer open. **P2**: customer on sale, **payment methods + split payment** (card terminal, Whish/OMT, bank, on account), coupons, tax. **Skip**: calculator, email receipts (WhatsApp later) |
| POS 2 | Same features, different layout; order tax/shipping/discount inline | — | **Skip** (one layout) |
| POS 3 | Same, alternate layout | — | **Skip** |
| POS 4 | Table-style cart (product, qty, price), buttons for tax/shipping/discount | — | **Skip** |
| **POS 5** | Cart with **batch no.** column | — | **Opt** (batches) |
| POS 6–8 | Links to their restaurant, laundry and pharmacy products | — | **Skip** (other verticals) |

## 8. Promo

| Page | What it has | Us | Decision |
|---|---|---|---|
| **Coupons** | Name, code, description, type (% / fixed), discount, **usage limit**, valid from/to, status | ❌ | **P2** |
| **Gift Cards** | Card no, customer, issued, expiry, amount, **balance**, status (active / redeemed / expired); transaction details | ❌ | **Opt** (a gift card is a liability; needs its own ledger) |
| **Discount Plan** | Plan name → set of customers | ❌ | **P2** = our **price lists assigned to customers** |
| **Discount** | Name, value, plan, valid from/till, **valid on weekdays**, applicable products | ❌ | **P2** (promotions: % off item/category, date range, weekdays, buy X get Y) |

## 9. Purchases

| Page | What it has | Us | Decision |
|---|---|---|---|
| **Purchases** | Supplier, reference, date, status, total, **paid, due**, payment status; add purchase (products, tax, discount, shipping); **import purchase (CSV)** | 🟡 goods received (no supplier record, no due) | **P2**: suppliers + purchase invoices with paid/due; link our goods received to them |
| **Purchase Order** | Product, purchased amount, purchased qty, **in-stock qty** | ❌ | **P2** (POs + reorder suggestions from low stock) |
| **Purchase Return** | Supplier, reference, status, total, paid, due | ❌ | **P2** (return to supplier: stock out, credit from supplier) |

## 10. Finance & Accounts

| Page | What it has | Us | Decision |
|---|---|---|---|
| **Expenses** | Reference, name, category, description, date, amount, status | ✅ more: source, payee, paid-on date, review | — |
| Expense Category | Category, description, status | ✅ (seeded; edit API exists) | **P1**: categories screen in Settings |
| **Income** | Date, reference, **store**, category, notes, amount, **account** | 🟡 "other income" into the drawer | **P1**: income categories + income into any place (safe, bank) |
| Income Category | Code, name | ❌ | **P1** with the above |
| **Money Transfer** | Date, ref, from account, to account, amount | ✅ drawer → safe → head office | **P1**: let safe ↔ bank / wallet transfers show on a Transfers list |
| **Bank Accounts** (`account-list`) | Holder, account no, type, **opening balance**, notes | 🟡 bank/wallet places exist | **P1**: manage places (add/rename bank accounts, wallets, more drawers) + opening balances |
| Balance Sheet | Account, credit, debit, balance | — | **Skip**: not an accounting system. Our **balances per place and currency** page covers what a shop owner needs; accountant gets an export |
| Trial Balance | Account, debit, credit | — | **Skip** (accounting) |
| **Cash Flow** | Date, account, description, credit, debit, running balance, payment method | ✅ money in/out report | **P1**: add a running-balance **Transactions** view per place |
| **Account Statement** | Ref, date, category, description, amount, type, **running balance** for one account | ❌ | **P1**: statement per cash place (drawer, safe, bank). **P2**: customer/supplier statements |

## 11. People

| Page | What it has | Us | Decision |
|---|---|---|---|
| **Customers** | Code, name, email, phone, country, status; full address | ❌ | **P2** (with price list, credit limit, balance) |
| Billers | Code, biller, company, contact | — | **Skip**: our branch + employee is the "biller" |
| **Suppliers** | Code, name, email, phone, country, address | ❌ | **P2** |
| Stores | Store, user name, email, phone | ✅ branches | — |
| **Warehouses** | Warehouse, contact person, phone, total products, stock qty, address | ✅ locations | **P1**: manage locations (add a second store room, a van) with contact + stock totals |

## 12. HRM

| Page | What it has | Us | Decision |
|---|---|---|---|
| Employees (grid/list) | Totals (active, inactive, new joiners), cards with ID, role, department, joined | ✅ employees | **P1**: employee code + joined date (small) |
| Add Employee | Personal data, emergency contacts, bank details, shift, department | — | **Skip**: HR records out of scope (privacy too) |
| Departments, Designation | Org structure | — | **Skip** (roles cover it) |
| **Shifts** | Shift name, timing, week off | 🟡 our "shift" = drawer session | **Skip** schedules; drawer sessions ✅ |
| Attendance (employee & admin) | Clock in/out, breaks, overtime, total hours | ❌ | **Opt**: clock-in/out with the till PIN (simple, useful for cashiers) |
| Leaves, Leave Types, Holidays | Leave management | — | **Skip** |
| Payroll, Employee Salary, Payslip | Salary components, deductions, payslips | — | **Skip** (payroll out of scope). Salaries paid are recorded as expenses (category «رواتب») ✅; staff advances «سلفة» **P1** |

## 13. Reports

| Page | What it has | Us | Decision |
|---|---|---|---|
| **Sales Report** | Totals (amount, paid, unpaid, overdue); per product: SKU, name, brand, category, **sold qty, sold amount, in-stock qty**; filters date / store / product | ❌ | **P1** |
| **Best Seller** | Same per product, ranked | ❌ | **P1** (by units and by revenue) |
| Purchase Report | Ref, SKU, due date, product, in-stock, purchase qty, purchase amount | 🟡 receipts list | **P2** |
| Inventory Report / **Stock History** | Per product: **initial, added, sold, defective, final** for a period | ❌ | **P1**: straight from our stock ledger (opening, received, sold, returned, adjusted, transferred, closing) |
| **Sold Stock** | Per product: unit, qty, tax, total | ❌ | **P1** (part of sales report) |
| Invoice Report | Invoices with paid/due/overdue | ❌ | **P2** |
| Supplier Report / **Supplier Due** | Per supplier: items, amount, method / total, paid, due | ❌ | **P2** (payables) |
| Customer Report / **Customer Due** | Per customer: orders, amount / total, paid, due | ❌ | **P2** (receivables ageing) |
| **Product Report** | Per product: qty, price, total ordered, revenue | ❌ | **P1** (with margin) |
| Product Expiry Report | Serial, manufactured, expiry | ❌ | **Opt** |
| Product Quantity Alert | Total qty vs alert qty | ✅ (low-stock alert) | — |
| **Expense Report** | Expense, category, date, amount, status; filters category / payment method / status | ✅ payments page | **P1**: export to Excel |
| Income Report | Account credit/debit/balance | 🟡 money-in in our report | **P1** with income categories |
| Tax Report | Purchase tax / sales tax per document | ❌ | **P2** when VAT is enabled |
| **Profit & Loss** | Monthly columns of income vs expense lines | 🟡 | **P1**: monthly **gross margin** (sales − frozen cost) and cash flow, clearly labelled — not "net profit" |
| Annual Report | 12 monthly columns | ❌ | **P1** as a 12-month view of the same report |

## 14. Content (CMS)

| Pages | Decision |
|---|---|
| Pages, Blog (all, tags, categories, comments), Countries / States / Cities, Testimonials, FAQ | **Skip**: website content management; the Miniyeh shop has its own CMS |

## 15. User Management

| Page | What it has | Us | Decision |
|---|---|---|---|
| Users | User, role, email, phone, password | ✅ employees | Ours: roles **per branch**, overrides, lockout, sessions ✅ |
| Roles & Permissions | Role name + status | ✅ | — |
| **Permissions** | Per module: allow all, read, write, create, delete, **import, export** | ✅ our catalogue is finer (limits, scopes) | **P1**: add `*.export` / `*.import` permissions as those features land |
| Delete Account Request | Users asking to delete their account | — | **Skip** (staff accounts are deactivated, never deleted: past sales keep the name) |

## 16. Pages

| Pages | Decision |
|---|---|
| Profile | ✅ "My account" (password, sessions) |
| Sign in / register / forgot / reset password (3 styles each) | ✅ sign-in. Register: **Skip** (no public signup). Forgot password: **Skip** by email; a manager resets it ✅ |
| Email verification, **two-step verification** | **P1**: two-factor (TOTP) for remote manager access — already in our security plan |
| **Lock screen** | **P1**: lock the till when the cashier steps away; PIN to unlock |
| 404 / 500 error pages | **P1**: proper not-found and error screens |
| Blank page, Pricing, Coming soon | **Skip** (pricing → our marketing site, Phase 4) |
| Under maintenance | 🟡 **Phase 4**: "updating, back in a minute" screen during a system update |

## 17. Settings

| Page | What it has | Us | Decision |
|---|---|---|---|
| Profile (general) | Name, username, phone, email, address | ✅ my account | — |
| **Security** | Change password ✅, change phone / email, **device management, account activity**, delete account | 🟡 password + sessions ✅ | **P1**: account activity (my sign-ins) — we have the audit data |
| Notifications | Push / desktop / email / SMS toggles per event | ❌ | **P1**: owner alerts via Telegram (daily summary, big drawer difference, void spike) |
| Connected Apps | Calendar, Figma, Dropbox, Slack, GitHub | — | **Skip** |
| System Settings | Google Captcha, Analytics, AdSense, Maps | — | **Skip** (no public site; no tracking in a staff app) |
| **Company Settings** | Company name, email, phone, fax, website, address | ✅ business | **P1**: logo upload, address, phone, tax number for receipts |
| **Localization** | Language, timezone, date/time format, **financial year start**, currency symbol position, decimal & thousand separators, allowed file types | 🟡 language ✅, digits ✅ | **P1**: timezone, date format, financial-year start month |
| **Prefixes** | Number prefixes for SKU, supplier, purchase, sale, return, customer, expense, transfer, adjustment, POS invoice, estimate, transaction, employee | ❌ (gap-free numbers ✅) | **P1**: configurable prefixes (e.g. «MNY-S-000123») |
| **Preference** | Module switches: coupons, offers, multi-language, multi-currency, SMS, stores, warehouses, barcode, QR, HRMS | 🟡 | **Phase 4** = our licence modules; a "modules on/off" page in P2 |
| Appearance | Light/dark/auto, accent colour, sidebar size, font | ✅ theme + brand colour | — |
| Social Authentication | Facebook / Twitter / Google / LinkedIn login | — | **Skip** (staff only, no social login) |
| Language | Languages with RTL flag and translation progress | ✅ AR/EN | **P2**: per-store wording overrides (in our design) |
| **Invoice Settings** | Logo, prefix, due days, **round off**, show company details, **header & footer terms** | ❌ | **P1** for the receipt: header lines, footer message, show/hide items |
| Invoice Templates | Templates for invoices, purchases, receipts | ❌ | **P1** one receipt layout (80/58 mm); **P2** A4 invoice template |
| **Printer** | Printer name, **connection type, IP, port** | ❌ | **P1** with the print helper (USB or network ESC/POS) |
| **POS settings** | POS printer, enabled payment methods (COD, cheque, card, PayPal, bank transfer, cash), **sound effects** | 🟡 sounds on ✅ | **P1**: POS settings page (sound on/off, receipt copies, held-sale limit, scanner). **P2**: payment methods |
| **Custom Fields** | Extra fields per module (label, type, default, required) | ❌ | **Opt** (useful for other stores) |
| Email settings / templates | PHP mailer, SMTP, SendGrid; templates | — | **Skip** for now (Telegram / WhatsApp fit better) |
| SMS settings / templates | Nexmo, 2Factor, Twilio | — | **Opt** later (WhatsApp first) |
| OTP | OTP type, digits, expiry | — | covered by our 2FA plan (authenticator app, no SMS) |
| GDPR Cookies | Cookie banner | — | **Skip** (no public site, no tracking cookies) |
| Payment Gateway | PayPal keys | — | **Skip** (in-store payments; card terminals are external) |
| Bank Accounts | Bank, account no, name, branch | 🟡 places | **P1** via "manage places" |
| **Tax Rates** | Name, % | ❌ | **P1** setting (0% now, 11% if VAT-registered); applied in **P2** |
| **Currencies** | Name, code, symbol, **exchange rate** | ✅ much stronger (history, morning check, frozen rates, banknote rounding) | — |
| Storage | AWS S3 | — | **Phase 4**: off-site backup target (S3-compatible) |
| **Ban IP Address** | IP, reason | ❌ | **Opt**: we already rate-limit and lock accounts; an IP block list is cheap to add for cloud installs |

## 18. Theme customizer (the gear on the right edge of every page)

| Option | Us | Decision |
|---|---|---|
| Layouts: Default, **Mini**, Two Column, Horizontal, Detached, Without Header | one layout | **P1: Mini** (collapsible icon-only sidebar, good on a small counter laptop). Other layouts **Skip**: each one doubles the RTL/LTR testing for no shop benefit |
| RTL switch | ✅ automatic | Direction follows the language (Arabic = RTL), so it can never be wrong |
| Fluid / Boxed width | fluid | **Skip** |
| Sidebar colour (solid / gradient) | store brand colour ✅ | **Skip** |
| Theme mode Light / Dark / **System** | light / dark ✅ | **P1: add System** |
| Theme colours | brand colour per store ✅ | Kept as a store setting (owner), not per user |

**P1 addition:** a per-person *Appearance* panel: light / dark / system, compact sidebar, **larger text** (for a till read from a standing position).

## 19. UI Interface (template building blocks)

Alerts, accordion, avatar, badges, buttons, button group, breadcrumb, cards, carousel, collapse,
dropdowns, grid, images, links, list group, modals, offcanvas, pagination, popovers, progress,
placeholders, spinner, tabs, toasts, tooltips, typography, clipboard, drag & drop, lightbox,
scrollbar, sweet alerts · 6 chart libraries · 13 icon sets · 14 form-control pages · basic and data tables.

**Decision:** not POS features. We have our own small component kit; we'll add the pieces our
screens actually need (**data table with sort / pagination / export**, **charts** for the dashboard
and reports, date-range picker) as each feature lands.

---

## Summary: what this adds to our plan

**Phase 1 (retail till), in order:**
1. **Sales returns** (now) and the **day report / register history**
2. **Sales page**: list, search by receipt number, filter, detail, reprint, void, return
3. Till extras: recent sales drawer, today's sales & profit, sale note, **gift receipt**, logged no-sale drawer, **lock screen**
4. **Reports**: sales by product, best sellers, stock history (opening → closing), product report with margin, monthly / annual gross margin + cash flow, **Excel/CSV export** on lists and reports
5. **Barcode generation + label printing**
6. Finance: income categories, manage places (bank accounts, wallets, drawers) with opening balances, **statement per place with running balance**, transactions list
7. Stock: adjustments list, multi-item transfers with a number, manage locations
8. Settings: company logo/address/tax no. for receipts, receipt header/footer, timezone & financial year, **document prefixes**, POS settings, printer, tax rate, owner notifications (Telegram)
9. Dashboard rebuilt around today: sales, returns, cash per currency, expenses, margin, top sellers, alerts, open shifts
10. Security: two-factor for managers, my account activity, 404/500 pages
11. Appearance per person: light / dark / system, compact sidebar, larger text

**Phase 2:** customers + price lists + credit (receivables), suppliers + purchases + purchase
returns + payables, quotations, A4 invoices, coupons & promotions, payment methods + split
payment, brands, sub-categories, generic variants/units, tax applied on sales.

**Optional modules:** batches & expiry, gift cards, warranties, custom fields, staff clock-in, SMS.

**Skipped on purpose:** super-admin SaaS pages, generic apps (chat, email, calendar…), online shop,
CMS/blog, HR & payroll, balance sheet / trial balance, social login, payment gateways, analytics &
captcha, multiple POS layouts.
