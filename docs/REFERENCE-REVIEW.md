# Reference review: DreamsPOS Retail POS and Grocery POS templates
nThe full page-by-page review of the Retail POS template is in [RETAIL-POS-PAGES.md](RETAIL-POS-PAGES.md).

Reviewed 2026-11-06, as a **feature reference only** (they are paid UI templates; we don't copy their
design or code). Every page of both was read: title, table columns, form fields, dialogs.

- Retail POS: <https://dreamspos.dreamstechnologies.com/retail-pos/html/index.html> (80 pages + 5 POS layouts)
- Grocery POS: <https://dreamspos.dreamstechnologies.com/grocery-pos/tailwind/index.html> (~65 pages)

**What they are:** front-end templates with static demo data. No real money logic, no permissions
enforcement, no ledger. Their value to us is the *checklist of screens a store expects to find*.

Legend: ✅ we have it · 🟡 we have the core, the screen needs more · 🔜 planned in our roadmap ·
➕ worth adding (new to our plan) · ⛔ deliberately not doing (and why)

---

## 1. The POS screen

| Their feature | Us | Notes / decision |
|---|---|---|
| Category tiles, product grid, search | ✅ | Ours is scanner-first; theirs is click-first |
| Cart with qty ± , remove, line edit | ✅ | |
| Hold order / held list / resume | ✅ | Ours re-prices on resume |
| Void | ✅ | Ours reverses stock and cash, needs permission + limit |
| Quick-cash buttons, change calculation | ✅ | Ours handles USD + LBP mixed; theirs single currency |
| Round-off | ✅ | Ours records the rounding on every sale |
| Discount (line, order) | ✅ | Ours enforces per-person limits server-side |
| Customer on the sale (walk-in default, add customer) | 🔜 Phase 2 | With price lists and credit |
| Split payment / multiple payment types (cash, card, cheque, deposit, points, gift card, QR) | ➕ Phase 2 | Jamrex is cash only, but **a sellable product needs** card (external terminal), Whish/OMT, bank transfer, on-account. Our cash places already model wallet/bank; add "payment methods" |
| Order tax, shipping cost | 🔜 | VAT setting (0% now); shipping only matters for delivery |
| Coupon code, gift card redeem, loyalty points | ➕ later | Promotions in Phase 2; gift cards/loyalty as optional modules |
| Recent transactions / orders drawer on the POS | ➕ Phase 1 | Reprint, return, void from the till |
| Today's sale / today's profit pop-ups on the POS | ➕ Phase 1 | From the shift summary; profit only with `reports.margin` |
| Cash register details (open, cash in/out, close) | 🟡 | We have it on the Cash page; add a register/session history view |
| "No-sale" drawer open | ➕ Phase 1 | Must be **logged** (classic theft signal) |
| Gift receipt (no prices) | ➕ Phase 1 | Small, useful |
| Email / resend receipt | ➕ later | WhatsApp share fits Lebanon better than email |
| Lock screen (Grocery) | ➕ Phase 1 | Cashier steps away → locks the till, PIN to return |
| Calculator | ⛔ | Not needed: payment screen computes everything |
| 5 alternative POS layouts | ⛔ | One excellent layout + touch-friendly sizing |

## 2. Inventory and stock

| Their feature | Us | Notes / decision |
|---|---|---|
| Product list, create product, import products | ✅ / 🔜 | Import from Miniyeh shop + Excel/CSV planned in Phase 1 |
| Categories | ✅ | |
| Sub-categories | ➕ Phase 2 | Add `parentId` to categories |
| Brands | 🔜 Phase 2 | |
| Units | 🟡 | We have packs (single/carton); generic units (kg, litre) with the scale later |
| Variant attributes | 🟡 | Items carry size + scent; a generic attribute list for other stores in Phase 2 |
| Warranties | ⛔ for now | Irrelevant to cleaning products; optional module for electronics stores |
| Print barcode / QR labels | 🔜 Phase 1 | Label printing is in our plan |
| Barcode management (generate barcodes for items without one) | ➕ Phase 1 | Generate internal EAN-13 codes |
| Price management (cost/retail/wholesale side by side, margin, **scheduled price changes**, bulk update, price labels) | ➕ Phase 2 | Strong idea; fits our price lists + append-only price history |
| Manage stock / stock overview with **stock value** | 🟡 | We have levels; add value at cost and reserved/available later |
| Stock adjustment | ✅ | Ours with reasons and per-person limits |
| Stock transfer | ✅ | Also between branches |
| Low stocks | ✅ | Plus our "restock shelves" alert they don't have |
| Expired products / batches | ➕ optional module | Batch + expiry tracking for stores that need it (food, pharmacy) |
| Damaged stock list (type, estimated loss, approval) | ➕ Phase 1 | We record "damaged" adjustments; add the list with loss at cost |
| Stock history (initial, added, sold, defective, final) | ➕ Phase 1 | A report over our stock ledger |

## 3. Sales

| Their feature | Us | Notes / decision |
|---|---|---|
| Sales list with paid / due / payment status | 🟡 | We have sales per shift; add a Sales page with filters |
| POS orders vs online orders | ⛔ | Online ordering is out of scope (the Miniyeh shop does that) |
| Invoices (A4) | 🔜 Phase 2 | Wholesale «فاتورة» |
| **Sales return** | 🔜 **next** | Being built now |
| Quotations | 🔜 Phase 2 | «عرض سعر» |

## 4. Promotions

| Coupons, gift cards, discount plans, offers (buy X get Y, % off category, flash sales), promo codes | 🔜 Phase 2 (offers) · ➕ later (gift cards, loyalty) |

## 5. Purchases and suppliers

| Purchases, purchase orders, purchase returns, suppliers, **supplier payments with payables ageing**, supplier statement | 🟡 / 🔜 Phase 2 | We have goods received + "payment for goods"; add suppliers as records, POs, returns to supplier, payables |

## 6. Finance

| Their feature | Us | Notes / decision |
|---|---|---|
| Expenses, expense categories | ✅ | Ours from any source, with review and paid-on date |
| Income, income categories | 🟡 | We have "other income"; add categories |
| Money transfer between accounts | ✅ | Drawer → safe → head office; bank/wallet as places |
| Bank accounts | ✅ | As payment sources |
| Cash flow | ✅ | Our money in / out report |
| Transactions view (every money movement, by type) | ➕ Phase 1 | Straight from our cash ledger |
| Account statement | 🔜 Phase 2 | Customer «كشف حساب», supplier statement |
| Balance sheet, trial balance | ⛔ | We are deliberately **not** an accounting system; we export clean data for the accountant |
| Profit & loss | 🟡 | We'll show **gross margin** (sales − frozen cost) and cash flow; a P&L view clearly labelled |

## 7. People

| Customers, customer groups, **customer credit with receivables ageing and limits** | 🔜 Phase 2 (already in our plan) |
| Billers | ⛔ | Our employees + branches cover it |
| Stores / warehouses | ✅ | Branches + locations |
| Loyalty & rewards | ➕ later, optional module |

## 8. HRM

| Employees | ✅ |
| Shifts (as schedules), attendance, leaves, holidays, departments, designations, payroll | ⛔ | Payroll/HR is out of scope (plan §Scope). Our "shift" is a cash drawer session. Possible later: clock-in/out from the till PIN |

## 9. Reports

| Sales report, best sellers, product report | 🔜 Phase 1 |
| Inventory report, stock history, sold stock, quantity alert | 🔜 Phase 1 |
| Expense report, income report | ✅ (payments page) |
| Purchase report, supplier report | 🔜 Phase 2 |
| Customer report, invoice report | 🔜 Phase 2 |
| Tax report | 🔜 when VAT is on |
| Annual report, P&L | 🔜 (as gross margin + cash flow) |
| Analytics: busiest hours, branch performance, staff performance, insights ("refunds spiked") | ➕ Phase 1–2 | Fits our owner alerts |
| **Export to Excel / CSV / PDF on every list** | ➕ Phase 1 | Accountants live in Excel; our plan already says "export everything" |

## 10. Users and settings

| Users, roles & permissions | ✅ | Ours are stronger: limits, scopes, no privilege escalation, server-enforced |
| Activity logs (by module, severity, device) | ✅ | Our append-only audit log; add filters by module/user |
| POS settings: scanner suffix/min length, unknown-barcode behaviour, receipt copies/footer, held-sale limits, cash drawer test, sounds & shortcuts | ➕ Phase 1 | Several are hard-coded today; move to settings |
| Invoice settings / templates, printer settings | 🔜 Phase 1 (printer) / Phase 2 (invoice) |
| Tax rates | 🔜 |
| Currencies with exchange rate | ✅ | Ours with history, morning confirmation, frozen per record |
| Localization, language | ✅ | Arabic-first + English |
| Prefixes (document numbering formats) | ➕ | Our numbers are gap-free; add configurable prefixes (e.g. «MNY-») |
| Payment gateway (PayPal), email/SMS/OTP, GDPR, social login, website settings, storage, ban IP | ⛔ | Website/SaaS features; not a staff-only installed POS |
| Content (CMS, blog, testimonials, FAQ), pricing page, coming soon | ⛔ | Website template pages, not POS features |

---

## What changes in our plan

**Added to Phase 1** (small, high value, fits the cash-and-control focus):
1. Sales returns (now) + **register / day report** (now)
2. Till: recent sales drawer (reprint / return / void), today's sales on the till, **lock screen**, logged **no-sale drawer open**, gift receipt
3. **Transactions** view over the cash ledger; **damaged stock** list with loss at cost; **stock history** report
4. **Export** (Excel/CSV/PDF) on lists and reports
5. POS settings page (scanner, receipt footer and copies, held-sale limits, sounds)
6. Barcode generation for items without one, label printing

**Added to Phase 2:** non-cash **payment methods** and split payment (card terminal, Whish/OMT,
bank, on-account); **price management** (wholesale/retail side by side, scheduled changes, bulk
update); sub-categories, brands, generic attributes; supplier records, POs, purchase returns,
**payables ageing**; customer groups; offers / coupons.

**Optional modules later:** batches & expiry, gift cards, loyalty, warranties, staff clock-in.

**Not doing, on purpose:** balance sheet / trial balance (not an accounting system), payroll & HR,
online orders, CMS/website pages, payment gateways, multiple POS layouts.

**Where we are already ahead of both templates:** real double-currency cash with frozen rates and
banknote rounding; append-only ledgers that can't be edited; blind drawer close; permission
limits and scopes enforced on the server; idempotent checkout; Arabic-first RTL throughout.
