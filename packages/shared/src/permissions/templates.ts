import type { PermissionKey, Scope } from "./catalogue.js";
import { PERMISSIONS } from "./catalogue.js";

/**
 * Starter roles every new installation gets. Stores edit, copy or deactivate them freely;
 * they are a starting point, not a fixed role system. Owners don't need a role (isOwner).
 */
export interface RoleTemplate {
  template: string;
  ar: string;
  en: string;
  descriptionAr: string;
  descriptionEn: string;
  permissions: ReadonlyArray<{ key: PermissionKey; limit?: number | null; scope?: Scope }>;
}

const all = (filter: (key: PermissionKey) => boolean, scope: Scope = "BRANCH") =>
  PERMISSIONS.filter((d) => filter(d.key)).map((d) => ({ key: d.key, limit: null, scope }));

const CASHIER: RoleTemplate["permissions"] = [
  { key: "sell" },
  { key: "sell.discount", limit: 500 }, // up to 5%
  { key: "sell.return", limit: 2000 }, // up to $20.00
  { key: "sell.hold" },
  { key: "sell.reprint" },
  { key: "sales.view", scope: "OWN" },
  { key: "items.view" },
  { key: "stock.view" },
  { key: "drawer.open" },
  { key: "drawer.close", scope: "OWN" },
  { key: "cash.expense", limit: 2000 }, // up to $20.00
  { key: "cash.transfer" },
];

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    template: "manager",
    ar: "مدير",
    en: "Manager",
    descriptionAr: "كل شيء ما عدا إدارة الموظفين والصلاحيات",
    descriptionEn: "Everything except managing staff and permissions",
    permissions: all((k) => !["staff.manage", "roles.manage", "system.update", "data.export"].includes(k), "ALL"),
  },
  {
    template: "accountant",
    ar: "محاسب",
    en: "Accountant",
    descriptionAr: "التقارير والصندوق والمراجعة، بدون بيع",
    descriptionEn: "Reports, cash and review; no selling",
    permissions: [
      ...all((k) => k.startsWith("reports."), "ALL"),
      { key: "sales.view", scope: "ALL" },
      { key: "items.view" },
      { key: "items.cost_view" },
      { key: "stock.view", scope: "ALL" },
      { key: "cash.expense_approve", scope: "ALL" },
      { key: "customers.view" },
      { key: "period.lock" },
      { key: "audit.view" },
    ],
  },
  {
    template: "supervisor",
    ar: "مشرف",
    en: "Supervisor",
    descriptionAr: "الكاشير مع الإلغاء والحسم ومراجعة المصاريف",
    descriptionEn: "Cashier plus voids, discounts and expense review",
    permissions: [
      ...CASHIER.filter((p) => !["sell.discount", "sell.return", "cash.expense", "sales.view", "drawer.close"].includes(p.key)),
      { key: "sell.discount", limit: 2000 }, // up to 20%
      { key: "sell.return", limit: 10000 }, // up to $100.00
      { key: "sell.void", limit: 10000 },
      { key: "sell.price_override", limit: 1000 },
      { key: "sales.view", scope: "BRANCH" },
      { key: "drawer.close", scope: "BRANCH" },
      { key: "cash.expense", limit: 10000 },
      { key: "cash.expense_approve", scope: "BRANCH" },
      { key: "stock.adjust", limit: 24 },
      { key: "stock.count" },
      { key: "stock.receive" },
      { key: "reports.sales", scope: "BRANCH" },
    ],
  },
  {
    template: "cashier",
    ar: "كاشير",
    en: "Cashier",
    descriptionAr: "البيع وفتح وتسكير صندوقه",
    descriptionEn: "Sell, and open and close their own drawer",
    permissions: CASHIER,
  },
  {
    template: "stock_keeper",
    ar: "أمين مستودع",
    en: "Stock keeper",
    descriptionAr: "استلام ونقل وجرد البضاعة",
    descriptionEn: "Receive, move and count stock",
    permissions: [
      { key: "items.view" },
      { key: "stock.view" },
      { key: "stock.receive" },
      { key: "stock.transfer" },
      { key: "stock.count" },
      { key: "labels.print" },
    ],
  },
  {
    template: "sales_rep",
    ar: "موزّع",
    en: "Sales rep",
    descriptionAr: "الطلبيات والتسليم والقبض من الزبائن",
    descriptionEn: "Orders, deliveries and collections",
    permissions: [
      { key: "rep.app" },
      { key: "vans.track_self" },
      { key: "rep.deliver" },
      { key: "rep.collect" },
      { key: "sell" },
      { key: "sales.view", scope: "OWN" },
      { key: "drawer.open" },
      { key: "drawer.close", scope: "OWN" },
      { key: "customers.view" },
      { key: "customers.edit" },
      { key: "debt.collect" },
      { key: "items.view" },
      { key: "sell.wholesale_price" },
      { key: "sell.credit", limit: 50000 }, // up to $500.00
    ],
  },
];
