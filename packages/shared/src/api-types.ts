import type { Appearance, Prefixes, ReceiptSettings, TaxSettings } from "./schemas/settings.js";
import type { EffectivePermissions } from "./permissions/resolve.js";
import type { Scope } from "./permissions/catalogue.js";
import type { ShiftCurrencySummary } from "./schemas/cash.js";

/** Response shapes shared by the API and the web app. */

export interface SetupStatus {
  setUp: boolean;
}

export interface BranchDto {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  addressAr: string;
  addressEn: string;
  phone: string;
  active: boolean;
}

export interface CurrencyDto {
  code: string;
  nameAr: string;
  nameEn: string;
  symbol: string;
  minorUnits: number;
  roundingStep: number;
  isBase: boolean;
  active: boolean;
}

export interface BusinessDto {
  nameAr: string;
  nameEn: string;
  brandColor: string;
  baseCurrency: string;
  defaultLocale: "ar" | "en";
  digits: "latn" | "arab";
  /** the shop's logo (a media URL), shown in the menu, on documents and receipts */
  logo: string | null;
}

export interface MeDto {
  id: string;
  displayName: string;
  username: string;
  isOwner: boolean;
  locale: "ar" | "en" | null;
  mustChangePassword: boolean;
  branchId: string | null;
  branches: BranchDto[];
  permissions: EffectivePermissions;
  business: BusinessDto;
  appearance: Appearance;
}

/** What printed documents say. */
export interface DocumentsDto {
  receipt: ReceiptSettings;
  prefixes: Prefixes;
  tax: TaxSettings;
}

/** One month of gross profit, base minor units. */
export interface MarginMonthDto {
  /** "2026-11" */
  month: string;
  sales: number;
  returns: number;
  net: number;
  cost: number;
  margin: number;
  /** sold lines with no cost on record: the margin is overstated by those */
  missingCost: number;
}

export interface RolePermissionDto {
  key: string;
  limit: number | null;
  scope: Scope;
}

export interface RoleDto {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  template: string | null;
  active: boolean;
  permissions: RolePermissionDto[];
  employeeCount: number;
}

export interface EmployeeDto {
  id: string;
  displayName: string;
  username: string;
  email: string | null;
  isOwner: boolean;
  active: boolean;
  locked: boolean;
  roles: { roleId: string; branchId: string | null }[];
  overrides: { key: string; effect: "GRANT" | "DENY"; limit: number | null; scope: Scope }[];
  lastSeenAt: string | null;
  createdAt: string;
}

export interface SessionDto {
  id: string;
  ip: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export interface AuditEventDto {
  id: string;
  at: string;
  actorName: string;
  action: string;
  entity: string;
  entityId: string | null;
  summary: string;
  before: unknown;
  after: unknown;
  ip: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  /** how many match, when asked for by page number */
  total?: number;
}

// ───────────── Catalogue ─────────────

export interface CategoryDto {
  id: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  active: boolean;
  /** a top-level category counts the items of its sub-categories too */
  itemCount: number;
  parentId: string | null;
}

export interface LookupDto {
  id: string;
  nameAr: string;
  nameEn: string;
  active: boolean;
  itemCount: number;
}

export interface AttributeDto {
  id: string;
  nameAr: string;
  nameEn: string;
  active: boolean;
  values: { id: string; nameAr: string; nameEn: string; itemCount: number }[];
}

export interface PackDto {
  id: string;
  kind: "UNIT" | "CARTON" | "OTHER";
  nameAr: string;
  nameEn: string;
  qtyBase: number;
  active: boolean;
  barcodes: string[];
  /** current retail price in base minor units; null = no price yet */
  price: number | null;
  /** current wholesale price (selling to shops); null = sells at the retail price on wholesale */
  wholesalePrice: number | null;
}

export interface ItemDto {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  sizeAr: string;
  sizeEn: string;
  variantAr: string;
  variantEn: string;
  categoryId: string | null;
  brandId: string | null;
  unitId: string | null;
  attributeValueIds: string[];
  imageUrl: string | null;
  active: boolean;
  trackStock: boolean;
  lowStockLevel: number | null;
  bundleMode: "PREPACKED" | "ASSEMBLED" | null;
  namesLocked: boolean;
  packs: PackDto[];
  /** cost of one base unit in milli-minor units; omitted unless the viewer may see costs */
  costMilli?: number | null;
}

/** What a scan resolves to: the item, the pack (bottle or carton) and its price. */
export interface ScanResultDto {
  item: ItemDto;
  pack: PackDto;
}

export interface PriceHistoryDto {
  id: string;
  packId: string;
  amount: number | null;
  actorName: string;
  source: string;
  reason: string;
  at: string;
}

// ───────────── Rates ─────────────

export interface RateDto {
  id: string;
  currencyCode: string;
  perBaseMajor: number;
  kind: "SET" | "CONFIRM";
  actorName: string;
  note: string;
  at: string;
}

export interface RateStatusDto {
  /** newest rate per non-base currency (null = never set) */
  current: Record<string, RateDto | null>;
  /** true when every non-base currency was set or confirmed today (branch time zone) */
  confirmedToday: boolean;
}

export interface LocationDto {
  id: string;
  branchId: string;
  kind: "BACKROOM" | "FLOOR" | "VAN" | "OTHER";
  nameAr: string;
  nameEn: string;
  isSalesDefault: boolean;
  /** VAN: the rep who sells from it */
  employeeId: string | null;
  active: boolean;
}

// ───────────── Stock ─────────────

export interface StockItemRef {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  sizeAr: string;
  sizeEn: string;
  variantAr: string;
  variantEn: string;
  imageUrl: string | null;
  lowStockLevel: number | null;
  /** size of the item's carton pack, if it has one */
  perCarton: number | null;
  /** the carton pack's id, for opening cartons */
  cartonPackId: string | null;
}

export interface StockAtLocation {
  locationId: string;
  sealed: number;
  loose: number;
}

export type StockAlert = "OUT" | "LOW" | "RESTOCK";

export interface StockLevelDto {
  item: StockItemRef;
  locations: StockAtLocation[];
  total: number;
  /** OUT: nothing anywhere · LOW: under the warning level · RESTOCK: shop floor empty, back room has some */
  alert: StockAlert | null;
}

export interface StockMoveDto {
  id: string;
  at: string;
  locationId: string;
  form: "SEALED" | "LOOSE";
  qtyBase: number;
  kind: string;
  reason: string;
  note: string;
  refType: string | null;
  refId: string | null;
  actorName: string;
}

export interface GoodsReceiptDto {
  id: string;
  number: number;
  /** the supplier on file it came from: its cost was added to what we owe them */
  supplierId: string | null;
  source: string;
  reference: string;
  note: string;
  actorName: string;
  at: string;
  /** qtyBase is the pack's size: units received = qtyPacks × qtyBase */
  lines: { id: string; itemId: string; nameAr: string; nameEn: string; packId: string; qtyPacks: number; qtyBase: number; locationId: string; form: "SEALED" | "LOOSE"; unitCostMilli: number; discountBp: number; returnedPacks: number }[];
  /** purchases only: payments and credits settle the oldest purchases first */
  pay: { owed: number; left: number; status: "PAID" | "PARTIAL" | "UNPAID"; dueAt: string; overdue: boolean } | null;
  /** what the delivery cost, base minor units */
  total: number;
  /** what was sent back to the supplier since, base minor units */
  returned: number;
}

export type PurchaseOrderState = "draft" | "approved" | "partial" | "received" | "closed" | "cancelled";
export interface PurchaseOrderDto {
  id: string;
  number: number;
  supplierId: string;
  supplierName: string;
  /** draft → approved → partial (some arrived) → received (all arrived); or closed by hand, or cancelled */
  state: PurchaseOrderState;
  expectedOn: string | null;
  note: string;
  /** base minor units, what we expect to pay */
  total: number;
  actorName: string;
  at: string;
  approvedByName: string | null;
  approvedAt: string | null;
  closedByName: string | null;
  closedAt: string | null;
  lines: { id: string; itemId: string; nameAr: string; nameEn: string; code: string; packId: string; packAr: string; packEn: string; qtyPacks: number; qtyBase: number; packCostMilli: number; discountBp: number; receivedPacks: number }[];
  /** deliveries received against it */
  receipts: { id: string; number: number; at: string; total: number }[];
}

export interface PurchaseReturnDto {
  id: string;
  number: number;
  supplierId: string;
  supplierName: string;
  receiptId: string;
  receiptNumber: number;
  reason: "damaged" | "expired" | "wrong" | "extra" | "other";
  reference: string;
  note: string;
  /** what came off the supplier's account, base minor units */
  total: number;
  actorName: string;
  at: string;
  lines: { itemId: string; nameAr: string; nameEn: string; qtyPacks: number; qtyBase: number; locationId: string; form: "SEALED" | "LOOSE"; unitCostMilli: number }[];
}

/** What the stock on hand is worth at today's average cost. */
export interface StockValueDto {
  /** milli-minor units */
  valueMilli: number;
  units: number;
  /** items in stock that have no cost yet (left out of the value) */
  missingCost: number;
  byLocation: { locationId: string; valueMilli: number; units: number }[];
}

export interface StockCountDto {
  id: string;
  locationId: string;
  status: "OPEN" | "APPROVED" | "CANCELLED";
  note: string;
  startedBy: string;
  startedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  lines: {
    itemId: string;
    item: Pick<StockItemRef, "nameAr" | "nameEn" | "sizeAr" | "sizeEn" | "variantAr" | "variantEn">;
    form: "SEALED" | "LOOSE";
    counted: number;
    expected: number;
    countedBy: string;
  }[];
}

// ───────────── Cash book ─────────────

export interface CashPlaceDto {
  id: string;
  branchId: string;
  kind: "DRAWER" | "SAFE" | "HEAD_OFFICE" | "BANK" | "WALLET" | "OWNER";
  nameAr: string;
  nameEn: string;
  active: boolean;
  /** per currency, minor units; only for people allowed to see cash positions */
  balances?: Record<string, number>;
}

export interface ShiftDto {
  id: string;
  number: number;
  cashPlaceId: string;
  employeeId: string;
  employeeName: string;
  status: "OPEN" | "CLOSED";
  openedAt: string;
  closedAt: string | null;
  closedByName: string | null;
  /** per currency; `expected` is null while the viewer may not see it (blind close) */
  summary: Record<string, Omit<ShiftCurrencySummary, "expected"> & { expected: number | null }>;
  /** close counts and their variance, once closed */
  closing: { currency: string; counted: number; expected: number; variance: number }[] | null;
}

export interface ExpenseCategoryDto {
  id: string;
  nameAr: string;
  nameEn: string;
  kind: "EXPENSE" | "GOODS";
  sortOrder: number;
  active: boolean;
}

export interface ExpenseDto {
  id: string;
  number: number;
  categoryId: string;
  currency: string;
  amount: number;
  cashPlaceId: string;
  shiftId: string | null;
  kind: "EXPENSE" | "GOODS";
  payee: string;
  /** the supplier on file this goods payment was for */
  supplierId: string | null;
  /** the day it was paid */
  paidAt: string;
  note: string;
  actorName: string;
  /** logged by the person viewing it (they can't review it) */
  mine: boolean;
  at: string;
  /** newest review decision; PENDING when none */
  status: "PENDING" | "APPROVED" | "REJECTED" | "QUESTION";
  reviews: { decision: "APPROVED" | "REJECTED" | "QUESTION"; note: string; actorName: string; at: string }[];
}

/** Per-currency totals plus their value in the base currency at each record's own frozen rate. */
export interface MoneyTotals {
  byCurrency: Record<string, number>;
  /** base minor units, rounded once at the end */
  base: number;
}

export interface MoneyReportDto {
  from: string;
  to: string;
  /** cash that came in */
  moneyIn: { sales: MoneyTotals; otherIncome: MoneyTotals; total: MoneyTotals };
  /** money paid out: expenses (spent) and payments for goods (became stock) */
  moneyOut: { expenses: MoneyTotals; goods: MoneyTotals; total: MoneyTotals };
  /** money in − money out (cash flow, never "profit") */
  net: MoneyTotals;
  byCategory: { categoryId: string; kind: "EXPENSE" | "GOODS"; count: number; totals: MoneyTotals }[];
  bySource: { cashPlaceId: string; count: number; totals: MoneyTotals }[];
}

// ───────────── Sales ─────────────

export interface SaleLineDto {
  id: string;
  itemId: string;
  packId: string;
  nameAr: string;
  nameEn: string;
  qty: number;
  qtyBase: number;
  unitPrice: number;
  discountBp: number;
  lineTotal: number;
  /** packs of this line already brought back */
  returnedQty: number;
  /** value already refunded for this line, base minor units */
  returnedAmount: number;
}

export interface SaleDto {
  id: string;
  number: number;
  at: string;
  shiftId: string;
  employeeName: string;
  customerName: string;
  /** the customer on file, when one was picked */
  customerId: string | null;
  /** left on the customer's account, base minor units */
  creditAmount: number;
  /** tax rate inside the prices when sold, basis points */
  taxBp: number;
  /** which prices the sale used: the shop's (retail) or a distributor's (wholesale) */
  priceList: PriceListKey;
  lines: SaleLineDto[];
  subtotal: number;
  discount: number;
  total: number;
  discountBp: number;
  /** the coupon used, and what it took off (part of `discount`) */
  couponCode: string | null;
  couponOff: number;
  rates: Record<string, number>;
  tendered: Record<string, number>;
  change: Record<string, number>;
  roundingMilli: number;
  approvedBy: string | null;
  voided: { reason: string; actorName: string; at: string } | null;
  returns: SaleReturnSummary[];
}

export interface ReturnLineDto {
  saleLineId: string;
  nameAr: string;
  nameEn: string;
  qty: number;
  amount: number;
  condition: "SELLABLE" | "DAMAGED";
}

/** A return as it shows on its sale: what came back, why, and who took it. */
export interface SaleReturnSummary {
  id: string;
  number: number;
  total: number;
  at: string;
  employeeName: string;
  reason: string;
  lines: ReturnLineDto[];
}

/** The returns list, with its figures over everything that matches, not just this page. */
export interface ReturnsPageDto extends Page<SaleReturnDto> {
  total: number;
  value: number;
  damagedQty: number;
}

/** Stock movements, with figures over everything that matches, not just this page. */
export interface MovementsPageDto extends Page<StockMovementDto> {
  total: number;
  unitsIn: number;
  unitsOut: number;
  /** cost of what left, milli-minor units */
  lossMilli: number;
}

export interface SaleReturnDto {
  id: string;
  number: number;
  saleId: string;
  saleNumber: number;
  /** the customer on the sale, if any */
  customerName: string;
  /** every unit sold has now come back; otherwise the return is partial */
  saleFullyReturned: boolean;
  at: string;
  employeeName: string;
  reason: string;
  total: number;
  /** taken off the customer's debt instead of being paid back, base minor units */
  creditAmount: number;
  refund: Record<string, number>;
  rates: Record<string, number>;
  roundingMilli: number;
  lines: ReturnLineDto[];
}

export interface HeldSaleDto {
  id: string;
  label: string;
  createdAt: string;
  cart: { packId: string; qty: number; discountBp: number }[];
  discountBp: number;
  priceList: PriceListKey;
}

/** a price list's id: "retail", "wholesale" or one the shop added */
export type PriceListKey = string;

export interface PriceListDto {
  id: string;
  nameAr: string;
  nameEn: string;
  isRetail: boolean;
  /** off retail, for packs without their own price on this list */
  discountBp: number;
  sortOrder: number;
  active: boolean;
  /** packs with their own price on this list */
  ownPrices: number;
  /** customers who buy at it */
  customers: number;
}

/** What the till needs to price on a list. Wholesale's own prices already come on each pack. */
export interface PriceRulesDto {
  id: string;
  discountBp: number;
  /** packId → own price, base minor units */
  prices: Record<string, number>;
}

/** One pack on a price list, for the list's page. */
export interface PriceListRowDto {
  packId: string;
  itemId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  packAr: string;
  packEn: string;
  qtyBase: number;
  categoryId: string | null;
  retail: number | null;
  own: number | null;
  /** what it sells for on this list */
  price: number | null;
  /** cost of the pack, milli-minor units; only for people who may see costs */
  costMilli: number | null;
}

/** Everything the till needs to start: my open shift, the rates, whether the day's rate is confirmed. */
export interface TillStateDto {
  shift: { id: string; number: number; cashPlaceId: string } | null;
  rates: Record<string, number>;
  rateConfirmedToday: boolean;
}

// ───────────── Day report (Z-report) ─────────────

export interface DayReportDto {
  date: string;
  branchId: string;
  sales: {
    count: number;
    /** before discounts */
    gross: number;
    discounts: number;
    /** what customers paid for completed (not voided) sales */
    total: number;
    voids: { count: number; total: number };
    returns: { count: number; total: number };
    /** total − returns */
    net: number;
    /** net minus the frozen cost of what left (lines without a cost are listed apart) */
    grossMargin: number;
    linesWithoutCost: number;
    averageBasket: number;
  };
  /** per currency, minor units of that currency, from the cash ledger of drawers and the safe */
  cash: Record<string, { sales: number; change: number; refunds: number; expenses: number; otherIncome: number; debtPayments: number; transfers: number; differences: number; net: number }>;
  /** rounding kept (+) / given away (−) over the day, milli base minor units */
  roundingMilli: number;
  expenses: { count: number; byCurrency: Record<string, number> };
  shifts: { id: string; number: number; employeeName: string; cashPlaceId: string; status: "OPEN" | "CLOSED"; openedAt: string; closedAt: string | null; variance: Record<string, number> | null }[];
  topItems: { itemId: string; nameAr: string; nameEn: string; qtyBase: number; amount: number }[];
  /** sales per hour of the day (store time), for the busiest-hours chart */
  byHour: { hour: number; count: number; total: number }[];
}

/** One stock movement with what a list needs to show it. */
export interface StockMovementDto {
  id: string;
  at: string;
  kind: string;
  reason: string;
  note: string;
  form: "SEALED" | "LOOSE";
  qtyBase: number;
  /** cost of one base unit at the time, milli-minor units */
  unitCostMilli: number | null;
  locationId: string;
  item: { id: string; code: string; nameAr: string; nameEn: string; sizeAr: string; sizeEn: string; variantAr: string; variantEn: string };
  groupId: string | null;
  refType: string | null;
  refId: string | null;
  actorName: string;
}

// ───────────── Income, transfers, statements ─────────────

export interface IncomeCategoryDto {
  id: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  active: boolean;
}

export interface IncomeDto {
  id: string;
  number: number;
  categoryId: string | null;
  currency: string;
  amount: number;
  cashPlaceId: string;
  payer: string;
  receivedAt: string;
  note: string;
  actorName: string;
  at: string;
}

export interface CashTransferDto {
  groupId: string;
  at: string;
  currency: string;
  amount: number;
  fromPlaceId: string;
  toPlaceId: string;
  note: string;
  actorName: string;
}

export interface CashStatementDto {
  placeId: string;
  currency: string;
  /** balance just before the period starts */
  opening: number;
  closing: number;
  moneyIn: number;
  moneyOut: number;
  rows: { id: string; at: string; kind: string; amount: number; balance: number; note: string; actorName: string; refType: string | null; refId: string | null }[];
  /** true when the period had more movements than were returned (oldest ones are cut) */
  truncated: boolean;
}

// ───────────── Reports by item ─────────────

export interface ItemSalesRowDto {
  itemId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  categoryId: string | null;
  /** base units sold (voided sales excluded) and returned */
  qtySold: number;
  qtyReturned: number;
  /** number of receipts the item appeared on */
  receipts: number;
  /** base minor units, after all discounts; returns already taken off in `net` */
  sales: number;
  returns: number;
  net: number;
  /** frozen cost of what left, milli-minor units; only with reports.margin */
  costMilli?: number | null;
  /** lines sold without a known cost: margin is incomplete when > 0 */
  missingCost?: number;
}

export interface ItemSalesReportDto {
  from: string;
  to: string;
  rows: ItemSalesRowDto[];
  totals: { qtySold: number; qtyReturned: number; sales: number; returns: number; net: number; costMilli?: number | null };
  showsMargin: boolean;
}

/** Sales per place they were made: the shop floor, each van, any other location. */
export interface LocationSalesRowDto {
  /** null: sales made before places were recorded */
  locationId: string | null;
  nameAr: string;
  nameEn: string;
  kind: "BACKROOM" | "FLOOR" | "VAN" | "OTHER" | null;
  /** the rep whose van it is */
  repName: string | null;
  receipts: number;
  /** base units sold, less returned */
  pieces: number;
  /** different items sold */
  products: number;
  sales: number;
  returns: number;
  net: number;
  /** left on customers' accounts at the sale (net of returns to account) */
  onAccount: number;
  /** cost of what was sold, milli-minor units; only for people who may see margin */
  costMilli?: number;
}
export interface LocationSalesReportDto {
  from: string;
  to: string;
  rows: LocationSalesRowDto[];
  totals: Omit<LocationSalesRowDto, "locationId" | "nameAr" | "nameEn" | "kind" | "repName">;
  /** net sales per day of the period, every day listed */
  days: { day: string; net: number }[];
  showsMargin: boolean;
}

export interface StockHistoryRowDto {
  itemId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  sizeAr: string;
  sizeEn: string;
  variantAr: string;
  variantEn: string;
  opening: number;
  received: number;
  sold: number;
  returned: number;
  adjusted: number;
  closing: number;
}

// ───────────── Customers & debts ─────────────

export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  address: string;
  taxNumber: string;
  notes: string;
  creditLimit: number;
  priceListId: string | null;
  active: boolean;
  /** what they owe now, base minor units; negative when the shop owes them */
  balance: number;
}

export type DebtMoveKind = "OPENING" | "SALE" | "PAYMENT" | "RETURN" | "VOID" | "WRITE_OFF";

export interface OpenDebtDto {
  saleId: string | null;
  saleNumber: number | null;
  at: string;
  amount: number;
  open: number;
}

export interface CustomerDetailDto extends CustomerDto {
  /** debts not yet paid, oldest first; payments clear the oldest first */
  openDebts: OpenDebtDto[];
}

export interface StatementLineDto {
  id: string;
  at: string;
  kind: DebtMoveKind;
  /** + owes more, − owes less */
  amount: number;
  /** balance after this line */
  balance: number;
  /** the sale or payment behind it */
  refId: string | null;
  number: number | null;
  note: string;
  actorName: string;
}

export interface DebtPaymentDto {
  id: string;
  number: number;
  customerId: string;
  at: string;
  amount: number;
  tendered: Record<string, number>;
  change: Record<string, number>;
  /** what the customer still owes after this payment */
  balance: number;
  employeeName: string;
  note: string;
}

export interface ReceivableRowDto {
  customerId: string;
  name: string;
  phone: string;
  creditLimit: number;
  balance: number;
  current: number;
  d31: number;
  d61: number;
  d91: number;
  lastPaymentAt: string | null;
}

// ───────────── The phone app ─────────────

/** Where this person's sales take stock from, and how much is there. */
export interface MyStockDto {
  location: { id: string; kind: LocationDto["kind"]; nameAr: string; nameEn: string } | null;
  levels: Record<string, { sealed: number; loose: number }>;
}

export interface MyDayDto {
  sales: number;
  total: number;
  /** left on customers' accounts today */
  onCredit: number;
  /** debts collected today, base minor units */
  collected: number;
  returns: number;
}

export interface PushKeyDto {
  /** the public key a browser subscribes with */
  publicKey: string;
}

export interface SupplierDto {
  id: string;
  name: string;
  contact: string;
  phone: string;
  address: string;
  taxNumber: string;
  notes: string;
  email: string;
  paymentTermsDays: number;
  active: boolean;
  /** what we owe them now, base minor units; negative when they owe us (credit with them) */
  balance: number;
}

export type SupplierMoveKind = "OPENING" | "PURCHASE" | "PAYMENT" | "RETURN" | "ADJUST";

export interface SupplierStatementLineDto {
  id: string;
  at: string;
  kind: SupplierMoveKind;
  /** + we owe more, − we owe less */
  amount: number;
  /** balance after this line */
  balance: number;
  /** the delivery or payment behind it */
  refId: string | null;
  number: number | null;
  note: string;
  actorName: string;
}

export interface PayableRowDto {
  supplierId: string;
  name: string;
  phone: string;
  balance: number;
  lastPaymentAt: string | null;
  paymentTermsDays: number;
  /** what is past its due date, base minor units */
  overdue: number;
  /** the oldest purchase still not fully paid */
  oldestUnpaidAt: string | null;
}

export type QuoteStatus = "OPEN" | "EXPIRED" | "ACCEPTED" | "CANCELLED";

export interface QuoteLineDto {
  packId: string;
  nameAr: string;
  nameEn: string;
  qty: number;
  unitPrice: number;
  discountBp: number;
  lineTotal: number;
}

export interface QuoteDto {
  id: string;
  number: number;
  at: string;
  customerId: string | null;
  customerName: string;
  priceList: PriceListKey;
  taxBp: number;
  subtotal: number;
  discount: number;
  total: number;
  discountBp: number;
  validUntil: string;
  note: string;
  /** EXPIRED: still open, but past its date */
  status: QuoteStatus;
  /** the sale that took it up */
  saleId: string | null;
  saleNumber: number | null;
  closedByName: string | null;
  closedAt: string | null;
  actorName: string;
  lines: QuoteLineDto[];
}

export interface InvoiceDto {
  id: string;
  number: number;
  at: string;
  saleId: string;
  saleNumber: number;
  customerId: string | null;
  customerName: string;
  customerAddress: string;
  customerPhone: string;
  customerTaxNumber: string;
  note: string;
  actorName: string;
  total: number;
  voided: boolean;
}

export interface InvoiceDetailDto extends InvoiceDto {
  sale: SaleDto;
}
