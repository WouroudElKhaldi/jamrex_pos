/**
 * The permission catalogue: the complete list of things an employee can be allowed to do.
 *
 * Permissions are code; roles are data. A store builds its own roles by picking from this list
 * (see the roles screen). Adding a feature = adding keys here. Never rename or remove a key that
 * has shipped: stored roles reference it. Mark it `deprecated` instead.
 */

export const MODULES = [
  "sell",
  "sales",
  "products",
  "inventory",
  "purchasing",
  "customers",
  "cash",
  "field",
  "reports",
  "staff",
  "settings",
  "system",
] as const;
export type ModuleKey = (typeof MODULES)[number];

/**
 * What a permission's limit measures.
 * - percent:  basis points (1000 = 10.00%)
 * - amount:   minor units of the base currency (USD cents)
 * - quantity: base units of stock
 */
export type LimitKind = "percent" | "amount" | "quantity";

export interface PermissionDef {
  readonly key: string;
  readonly module: ModuleKey;
  readonly ar: string;
  readonly en: string;
  /** set when the permission carries a limit; above it, a higher-limit approver must step in */
  readonly limit?: LimitKind;
  /** whether OWN / BRANCH / ALL makes sense for this permission */
  readonly scoped?: boolean;
  /** shown with a warning on the roles screen */
  readonly sensitive?: boolean;
  /** the roadmap phase whose screens use it; earlier phases can already assign it */
  readonly phase: 0 | 1 | 2 | 3 | 4;
}

const p = <const T extends PermissionDef>(d: T) => d;

export const PERMISSIONS = [
  // ── Sell (till) ──
  p({ key: "sell", module: "sell", ar: "بيع", en: "Sell", phase: 1 }),
  p({ key: "sell.discount", module: "sell", ar: "حسم", en: "Give a discount", limit: "percent", phase: 1 }),
  p({ key: "sell.price_override", module: "sell", ar: "تعديل السعر عند البيع", en: "Change a price at the till", limit: "percent", sensitive: true, phase: 1 }),
  p({ key: "sell.void", module: "sell", ar: "إلغاء بيعة", en: "Void a sale", limit: "amount", sensitive: true, phase: 1 }),
  p({ key: "sell.return", module: "sell", ar: "مرتجع", en: "Accept a return", limit: "amount", phase: 1 }),
  p({ key: "sell.return_no_receipt", module: "sell", ar: "مرتجع بدون وصل", en: "Return without a receipt", sensitive: true, phase: 1 }),
  p({ key: "sell.credit", module: "sell", ar: "بيع بالدين", en: "Sell on credit", limit: "amount", phase: 2 }),
  p({ key: "sell.wholesale_price", module: "sell", ar: "البيع بسعر الجملة", en: "Sell at wholesale price", phase: 1 }),
  p({ key: "sell.hold", module: "sell", ar: "تعليق بيعة", en: "Hold a sale", phase: 1 }),
  p({ key: "sell.reprint", module: "sell", ar: "إعادة طباعة وصل", en: "Reprint a receipt", phase: 1 }),

  // ── Sales history ──
  p({ key: "sales.view", module: "sales", ar: "عرض المبيعات", en: "View sales", scoped: true, phase: 1 }),
  p({ key: "sales.invoice", module: "sales", ar: "إصدار فاتورة", en: "Issue invoices", phase: 1 }),
  p({ key: "sales.quote", module: "sales", ar: "عرض سعر", en: "Create quotes", phase: 1 }),

  // ── Products ──
  p({ key: "items.view", module: "products", ar: "عرض الأصناف", en: "View items", phase: 1 }),
  p({ key: "items.edit", module: "products", ar: "تعديل الأصناف", en: "Edit items", phase: 1 }),
  p({ key: "items.price", module: "products", ar: "تعديل الأسعار", en: "Change prices", sensitive: true, phase: 1 }),
  p({ key: "items.cost_view", module: "products", ar: "رؤية الكلفة", en: "See cost prices", phase: 1 }),
  p({ key: "items.cost_edit", module: "products", ar: "تعديل الكلفة", en: "Change cost prices", sensitive: true, phase: 1 }),
  p({ key: "items.import", module: "products", ar: "استيراد الأصناف", en: "Import items", phase: 1 }),
  p({ key: "labels.print", module: "products", ar: "طباعة ملصقات", en: "Print labels", phase: 1 }),
  p({ key: "pricelists.manage", module: "products", ar: "إدارة لوائح الأسعار", en: "Manage price lists", phase: 1 }),
  p({ key: "promotions.manage", module: "products", ar: "إدارة العروض", en: "Manage promotions", phase: 2 }),

  // ── Inventory ──
  p({ key: "stock.view", module: "inventory", ar: "عرض المخزون", en: "View stock", scoped: true, phase: 1 }),
  p({ key: "stock.receive", module: "inventory", ar: "استلام بضاعة", en: "Receive goods", phase: 1 }),
  p({ key: "stock.transfer", module: "inventory", ar: "نقل بضاعة", en: "Transfer stock", phase: 1 }),
  p({ key: "stock.adjust", module: "inventory", ar: "تصحيح بضاعة", en: "Adjust stock", limit: "quantity", sensitive: true, phase: 1 }),
  p({ key: "stock.count", module: "inventory", ar: "جرد", en: "Count stock", phase: 1 }),
  p({ key: "stock.count_approve", module: "inventory", ar: "اعتماد الجرد", en: "Approve stock counts", sensitive: true, phase: 1 }),

  // ── Purchasing ──
  p({ key: "suppliers.manage", module: "purchasing", ar: "إدارة الموردين", en: "Manage suppliers", phase: 1 }),
  p({ key: "po.create", module: "purchasing", ar: "إنشاء طلب شراء", en: "Create purchase orders", phase: 1 }),
  p({ key: "po.approve", module: "purchasing", ar: "اعتماد طلب شراء", en: "Approve purchase orders", limit: "amount", phase: 1 }),
  p({ key: "supplier.pay", module: "purchasing", ar: "الدفع للمورّد", en: "Pay suppliers", limit: "amount", sensitive: true, phase: 1 }),
  p({ key: "supplier.return", module: "purchasing", ar: "إرجاع بضاعة للمورّد", en: "Return goods to suppliers", sensitive: true, phase: 1 }),

  // ── Customers ──
  p({ key: "customers.view", module: "customers", ar: "عرض الزبائن", en: "View customers", phase: 2 }),
  p({ key: "customers.edit", module: "customers", ar: "تعديل الزبائن", en: "Edit customers", phase: 2 }),
  p({ key: "customers.credit_limit", module: "customers", ar: "تحديد سقف الدين", en: "Set credit limits", sensitive: true, phase: 2 }),
  p({ key: "debt.collect", module: "customers", ar: "قبض دين", en: "Collect debt payments", phase: 2 }),
  p({ key: "debt.write_off", module: "customers", ar: "شطب دين", en: "Write off debt", limit: "amount", sensitive: true, phase: 2 }),

  // ── Cash ──
  p({ key: "drawer.open", module: "cash", ar: "فتح الصندوق", en: "Open a drawer", phase: 1 }),
  p({ key: "drawer.close", module: "cash", ar: "تسكير الصندوق", en: "Close a drawer", scoped: true, phase: 1 }),
  p({ key: "drawer.see_expected", module: "cash", ar: "رؤية المفروض قبل العدّ", en: "See expected cash before counting", sensitive: true, phase: 1 }),
  p({ key: "cash.expense", module: "cash", ar: "تسجيل مصروف", en: "Record an expense", limit: "amount", phase: 1 }),
  p({ key: "cash.expense_approve", module: "cash", ar: "مراجعة المصاريف", en: "Review expenses", scoped: true, phase: 1 }),
  p({ key: "cash.transfer", module: "cash", ar: "تسليم الغلّة للخزنة", en: "Transfer takings to the safe", phase: 1 }),
  p({ key: "cash.safe", module: "cash", ar: "إدارة الخزنة", en: "Manage the safe", sensitive: true, phase: 1 }),
  p({ key: "cash.head_office", module: "cash", ar: "تحويل للإدارة", en: "Send cash to head office", sensitive: true, phase: 1 }),
  p({ key: "cash.pay_other", module: "cash", ar: "دفع من البنك أو المحفظة أو جيبة المالك", en: "Record payments from bank, wallet or owner", sensitive: true, phase: 1 }),
  p({ key: "cash.advance", module: "cash", ar: "سلفة موظف", en: "Give a staff advance", limit: "amount", phase: 1 }),
  p({ key: "rate.set", module: "cash", ar: "تحديد سعر الصرف", en: "Set the exchange rate", sensitive: true, phase: 1 }),

  // ── Field sales ──
  p({ key: "rep.app", module: "field", ar: "تطبيق الموزّع", en: "Use the rep app", phase: 3 }),
  p({ key: "rep.deliver", module: "field", ar: "تسليم طلبيات", en: "Record deliveries", phase: 3 }),
  p({ key: "rep.collect", module: "field", ar: "قبض من الزبائن", en: "Collect payments", phase: 3 }),
  p({ key: "rep.settle", module: "field", ar: "تسوية الموزّع", en: "Settle a rep's day", sensitive: true, phase: 3 }),
  p({ key: "vans.manage", module: "field", ar: "إدارة الفانات", en: "Manage vans", phase: 1 }),
  p({ key: "vans.track_self", module: "field", ar: "مشوار بالفان (مشاركة موقعي)", en: "Drive a van (share my location)", phase: 1 }),
  p({ key: "vans.view_map", module: "field", ar: "خريطة الفانات المباشرة", en: "See the live van map", sensitive: true, phase: 1 }),

  // ── Reports ──
  p({ key: "reports.sales", module: "reports", ar: "تقارير المبيعات", en: "Sales reports", scoped: true, phase: 1 }),
  p({ key: "reports.margin", module: "reports", ar: "الربح الإجمالي", en: "Gross margin", scoped: true, phase: 1 }),
  p({ key: "reports.cash", module: "reports", ar: "تقارير الصندوق", en: "Cash reports", scoped: true, phase: 1 }),
  p({ key: "reports.stock", module: "reports", ar: "تقارير المخزون", en: "Stock reports", scoped: true, phase: 1 }),
  p({ key: "reports.control", module: "reports", ar: "تقارير الرقابة", en: "Control reports", scoped: true, sensitive: true, phase: 1 }),
  p({ key: "reports.export", module: "reports", ar: "تصدير التقارير", en: "Export reports", phase: 1 }),

  // ── Staff & access ──
  p({ key: "staff.view", module: "staff", ar: "عرض الموظفين", en: "View employees", phase: 0 }),
  p({ key: "staff.manage", module: "staff", ar: "إدارة الموظفين", en: "Manage employees", sensitive: true, phase: 0 }),
  p({ key: "roles.manage", module: "staff", ar: "إدارة الأدوار والصلاحيات", en: "Manage roles and permissions", sensitive: true, phase: 0 }),
  p({ key: "devices.manage", module: "staff", ar: "إدارة الأجهزة", en: "Manage registered tills", sensitive: true, phase: 0 }),
  p({ key: "sessions.manage", module: "staff", ar: "إنهاء جلسات الموظفين", en: "Sign employees out", sensitive: true, phase: 0 }),

  // ── Settings ──
  p({ key: "settings.manage", module: "settings", ar: "الإعدادات", en: "Change settings", sensitive: true, phase: 0 }),
  p({ key: "branches.manage", module: "settings", ar: "إدارة الفروع", en: "Manage branches", sensitive: true, phase: 0 }),
  p({ key: "period.lock", module: "settings", ar: "إقفال الشهر", en: "Lock a month", sensitive: true, phase: 2 }),

  // ── System ──
  p({ key: "audit.view", module: "system", ar: "سجل الحركات", en: "View the audit log", phase: 0 }),
  p({ key: "data.export", module: "system", ar: "تصدير كل البيانات", en: "Export all data", sensitive: true, phase: 0 }),
  p({ key: "system.backup", module: "system", ar: "النسخ الاحتياطي", en: "Manage backups", sensitive: true, phase: 0 }),
  p({ key: "system.update", module: "system", ar: "تحديث النظام", en: "Update the system", sensitive: true, phase: 4 }),
] as const satisfies readonly PermissionDef[];

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const PERMISSION_KEYS = PERMISSIONS.map((d) => d.key) as unknown as readonly [PermissionKey, ...PermissionKey[]];

const BY_KEY: ReadonlyMap<string, PermissionDef> = new Map(PERMISSIONS.map((d) => [d.key, d]));

export function permissionDef(key: string): PermissionDef | undefined {
  return BY_KEY.get(key);
}

export function isPermissionKey(key: string): key is PermissionKey {
  return BY_KEY.has(key);
}

export const SCOPES = ["OWN", "BRANCH", "ALL"] as const;
export type Scope = (typeof SCOPES)[number];
export const SCOPE_RANK: Record<Scope, number> = { OWN: 0, BRANCH: 1, ALL: 2 };
