import type { ReactNode } from "react";
import {
  ArrowLeftRight,
  BadgePercent,
  Banknote,
  Barcode,
  BookOpenText,
  Boxes,
  Building2,
  ChartColumn,
  ChartLine,
  ClipboardList,
  Coins,
  FileText,
  FolderTree,
  Gauge,
  Hash,
  History,
  Landmark,
  LayoutDashboard,
  ListChecks,
  Map as MapIcon,
  MapPin,
  Package,
  PackagePlus,
  Palette,
  ScanLine,
  Percent,
  Printer,
  Receipt,
  ReceiptText,
  RotateCcw,
  Route,
  ScrollText,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tags,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { PermissionKey } from "@pos/shared";
import { useI18n } from "@/i18n/i18n";

export interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  /** shown only to people holding one of these */
  anyOf?: PermissionKey[];
  /** not built yet: shown greyed with the phase it arrives in */
  soon?: 1 | 2 | 3;
}

export interface NavSection {
  key: string;
  title: string;
  items: NavItem[];
}

/**
 * The whole menu, in sections. Order and grouping follow what store staff expect from a POS
 * (see docs/RETAIL-POS-PAGES.md); pages still to come are listed with their phase.
 */
export function useNav(): NavSection[] {
  const { t } = useI18n();
  const m = t.menu;
  const i = "size-[18px]";
  const sales: PermissionKey[] = ["sales.view"];
  const stock: PermissionKey[] = ["stock.view"];
  const items: PermissionKey[] = ["items.view"];
  const money: PermissionKey[] = ["cash.expense", "cash.safe", "reports.cash"];
  return [
    {
      key: "main",
      title: m.sections.main,
      items: [
        { to: "/", label: m.dashboard, icon: <LayoutDashboard className={i} /> },
        { to: "/rates", label: m.rates, icon: <TrendingUp className={i} /> },
      ],
    },
    {
      key: "sell",
      title: m.sections.sell,
      items: [
        { to: "/sell", label: m.pos, icon: <ShoppingCart className={i} />, anyOf: ["sell"] },
        { to: "/sales", label: m.sales, icon: <ReceiptText className={i} />, anyOf: sales },
        { to: "/sales/returns", label: m.returns, icon: <RotateCcw className={i} />, anyOf: sales },
        { to: "/quotations", label: m.quotations, icon: <FileText className={i} />, anyOf: ["sales.quote"] },
        { to: "/invoices", label: m.invoices, icon: <Receipt className={i} />, anyOf: ["sales.invoice"] },
      ],
    },
    {
      key: "inventory",
      title: m.sections.inventory,
      items: [
        { to: "/products", label: m.products, icon: <Package className={i} />, anyOf: items },
        { to: "/inventory/low", label: m.lowStock, icon: <TrendingDown className={i} />, anyOf: stock },
        { to: "/products/categories", label: m.categories, icon: <FolderTree className={i} />, anyOf: items },
        { to: "/labels", label: m.labels, icon: <Barcode className={i} />, anyOf: ["labels.print"] },
        { to: "/sub-categories", label: m.subCategories, icon: <FolderTree className={i} />, anyOf: ["items.edit"] },
        { to: "/brands", label: m.brands, icon: <Tags className={i} />, anyOf: ["items.edit"] },
        { to: "/units", label: m.units, icon: <Hash className={i} />, anyOf: ["items.edit"] },
        { to: "/attributes", label: m.attributes, icon: <ListChecks className={i} />, anyOf: ["items.edit"] },
      ],
    },
    {
      key: "stock",
      title: m.sections.stock,
      items: [
        { to: "/inventory", label: m.stockLevels, icon: <Boxes className={i} />, anyOf: stock },
        { to: "/inventory/receipts", label: m.receipts, icon: <PackagePlus className={i} />, anyOf: stock },
        { to: "/inventory/adjustments", label: m.adjustments, icon: <ClipboardList className={i} />, anyOf: stock },
        { to: "/inventory/transfers", label: m.transfers, icon: <ArrowLeftRight className={i} />, anyOf: stock },
        { to: "/inventory/counts", label: m.counts, icon: <ListChecks className={i} />, anyOf: ["stock.count"] },
      ],
    },
    {
      key: "finance",
      title: m.sections.finance,
      items: [
        { to: "/cash", label: m.cash, icon: <Banknote className={i} />, anyOf: ["drawer.open", ...money] },
        { to: "/payments", label: m.payments, icon: <Wallet className={i} />, anyOf: money },
        { to: "/finance/income", label: m.income, icon: <TrendingUp className={i} />, anyOf: ["cash.safe", "reports.cash", "drawer.open", "cash.pay_other"] },
        { to: "/finance/transfers", label: m.moneyTransfers, icon: <ArrowLeftRight className={i} />, anyOf: ["cash.safe", "cash.transfer", "reports.cash"] },
        { to: "/finance/accounts", label: m.accounts, icon: <Landmark className={i} />, anyOf: ["cash.safe", "reports.cash"] },
        { to: "/finance/statement", label: m.statement, icon: <BookOpenText className={i} />, anyOf: ["cash.safe", "reports.cash"] },
        { to: "/finance/categories", label: m.expenseCategories, icon: <Tags className={i} />, anyOf: ["settings.manage"] },
      ],
    },
    {
      key: "purchases",
      title: m.sections.purchases,
      items: [
        { to: "/purchases", label: m.purchases, icon: <ShoppingBag className={i} />, anyOf: ["stock.view", "suppliers.manage", "supplier.pay"] },
        { to: "/payables", label: m.payables, icon: <Wallet className={i} />, anyOf: ["suppliers.manage", "supplier.pay"] },
        { to: "/purchase-orders", label: m.purchaseOrders, icon: <ClipboardList className={i} />, anyOf: ["po.create", "po.approve", "stock.receive", "suppliers.manage"] },
        { to: "/purchase-returns", label: m.purchaseReturns, icon: <RotateCcw className={i} />, anyOf: ["supplier.return", "stock.view", "suppliers.manage", "supplier.pay"] },
      ],
    },
    {
      key: "promo",
      title: m.sections.promo,
      items: [
        { to: "/price-lists", label: m.priceLists, icon: <Tags className={i} />, anyOf: ["pricelists.manage"] },
        { to: "/discounts", label: m.discounts, icon: <Percent className={i} />, anyOf: ["promotions.manage"] },
        { to: "/coupons", label: m.coupons, icon: <BadgePercent className={i} />, anyOf: ["promotions.manage"] },
      ],
    },
    {
      key: "field",
      title: m.sections.field,
      items: [
        { to: "/trip", label: m.myTrip, icon: <Route className={i} />, anyOf: ["vans.track_self"] },
        { to: "/vans/map", label: m.vanMap, icon: <MapIcon className={i} />, anyOf: ["vans.view_map"] },
        { to: "/vans", label: m.vans, icon: <Truck className={i} />, anyOf: ["vans.manage", "vans.view_map"] },
      ],
    },
    {
      key: "people",
      title: m.sections.people,
      items: [
        { to: "/customers", label: m.customers, icon: <UsersRound className={i} />, anyOf: ["customers.view"] },
        { to: "/suppliers", label: m.suppliers, icon: <Truck className={i} />, anyOf: ["suppliers.manage", "supplier.pay"] },
        { to: "/settings/branches", label: m.branches, icon: <Building2 className={i} />, anyOf: ["branches.manage"] },
        { to: "/settings/locations", label: m.locations, icon: <MapPin className={i} />, anyOf: ["branches.manage", "stock.view"] },
      ],
    },
    {
      key: "reports",
      title: m.sections.reports,
      items: [
        { to: "/reports/day", label: m.dayReport, icon: <ChartColumn className={i} />, anyOf: ["reports.sales"] },
        { to: "/reports/sales", label: m.salesReport, icon: <ChartLine className={i} />, anyOf: ["reports.sales"] },
        { to: "/reports/places", label: m.placesReport, icon: <MapPin className={i} />, anyOf: ["reports.sales"] },
        { to: "/reports/best-sellers", label: m.bestSellers, icon: <Gauge className={i} />, anyOf: ["reports.sales"] },
        { to: "/reports/stock-history", label: m.stockHistory, icon: <History className={i} />, anyOf: ["reports.stock"] },
        { to: "/reports/receivables", label: m.receivables, icon: <Wallet className={i} />, anyOf: ["customers.view"] },
        { to: "/reports/margin", label: m.marginReport, icon: <ChartLine className={i} />, anyOf: ["reports.margin"] },
      ],
    },
    {
      key: "users",
      title: m.sections.users,
      items: [
        { to: "/staff", label: m.staff, icon: <Users className={i} />, anyOf: ["staff.view"] },
        { to: "/roles", label: m.roles, icon: <ShieldCheck className={i} />, anyOf: ["staff.view", "roles.manage"] },
        { to: "/audit", label: m.audit, icon: <ScrollText className={i} />, anyOf: ["audit.view"] },
      ],
    },
    {
      key: "settings",
      title: m.sections.settings,
      items: [
        { to: "/settings/business", label: m.business, icon: <Store className={i} />, anyOf: ["settings.manage"] },
        { to: "/settings/currencies", label: m.currencies, icon: <Coins className={i} />, anyOf: ["settings.manage"] },
        { to: "/settings/receipt", label: m.receiptSettings, icon: <Printer className={i} />, anyOf: ["settings.manage"] },
        { to: "/settings/taxes", label: m.taxes, icon: <Percent className={i} />, anyOf: ["settings.manage"] },
        { to: "/settings/prefixes", label: m.prefixes, icon: <Hash className={i} />, anyOf: ["settings.manage"] },
        { to: "/settings/devices", label: m.devices, icon: <ScanLine className={i} /> },
        { to: "/settings/appearance", label: m.appearance, icon: <Palette className={i} /> },
      ],
    },
  ];
}
